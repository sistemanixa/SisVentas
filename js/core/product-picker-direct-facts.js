(function(root){
  'use strict';
  const modules={venta:'venta',presupuesto:'presupuesto',asistente:'asistente',kits:'kits','ot-adicional':'ordentrabajo','ot-correccion':'ordentrabajo','stock-oficina':'stockoficina'};
  const fields=['principales','todo','nombre','marca','codigo','descripcion','proveedor','categoria'];
  const key=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
  const deny=()=>error('DENIED','No tenés permiso vigente para seleccionar.');
  const error=(code,message)=>Object.assign(Error(message),{code:'SV_PRODUCT_PICKER_'+code});
  const normalized=x=>String(x??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const active=p=>p&&p.activo!==false&&p.activo!==0&&normalized(p.activo)!=='false'&&normalized(p.estado)!=='inactivo'&&!p.eliminado;
  // Same legacy markers and classification as cotizador/purchase-catalog-policy.js.
  function labor(product){
    product=product||{};
    const explicit=product.esManoDeObra===true||product.esManoDeObra===1||normalized(product.esManoDeObra)==='true'||product.esManoObra===true||product.esManoObra===1||normalized(product.esManoObra)==='true';
    if(explicit)return true;
    const category=normalized(product.categoria||product.catId||product.tipoProducto),name=normalized(product.nombre||product.descripcion);
    return category.includes('mano de obra')||/^mano de obra\b/.test(name);
  }
  const identity=(p,k)=>{const code=String(p.codigo||'').trim().toUpperCase(),id=String(p.id||p.idProducto||'').trim();return code?'codigo:'+code:id?'id:'+id:'key:'+k;};
  const moduleAllowed=(p,m)=>p?.indiceModulos?.[m]===true&&!Object.values(p.bloqueados||{}).includes(m);
  function action(p,role,group,name,defaults){
    const value=p.acciones?.[group]?.[name];
    return value===undefined?(defaults===null||defaults.includes(role)):value===true;
  }
  function bindSale(_item,detail,options={}){
    const fields=(value,names)=>value&&typeof value==='object'&&!Array.isArray(value)&&
      Object.keys(value).length===names.length&&names.every(name=>Object.hasOwn(value,name));
    if(!fields(detail,['itemType','cost'])||!['labor','product'].includes(detail.itemType)||
      (options.itemType&&options.itemType!=='all'&&options.itemType!==detail.itemType))throw error('REVIEW','El tipo de producto requiere revisión.');
    const cost=detail.cost;
    if(cost?.state==='pending'&&fields(cost,['state']))return {itemType:detail.itemType,cost:{state:'pending'}};
    if(!fields(cost,['state','unitARS','version','origin'])||cost.state!=='known'||!Number.isFinite(cost.unitARS)||cost.unitARS<0||
      cost.version!==1||cost.origin!=='catalogo_verificado')throw error('REVIEW','El costo del producto requiere revisión.');
    return {itemType:detail.itemType,cost:{state:'known',unitARS:cost.unitARS,version:1,origin:'catalogo_verificado'}};
  }
  function canonical(value){
    if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
    if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
    return JSON.stringify(value);
  }
  async function digest(subtle,value){
    const bytes=await subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function optionsFor(consumer,options){
    if(!options||typeof options.documentId!=='string'||options.documentId.length<1||options.documentId.length>160)throw deny();
    const sale=['venta','presupuesto','asistente'].includes(consumer),ot=consumer.startsWith('ot-');
    const allowed=['documentId',...(sale||ot?['currency']:[]),...(sale||consumer==='kits'?['operation']:[]),
      ...(consumer==='asistente'?['itemType']:[]),...(ot?['otKey']:[]),...(consumer==='ot-correccion'?['rowIndex']:[])];
    if(Object.keys(options).some(k=>!allowed.includes(k)))throw deny();
    if(sale&&!['ARS','USD'].includes(options.currency)||ot&&(options.currency!=='ARS'||!key(options.otKey)||options.otKey!==options.documentId))throw deny();
    if((sale||consumer==='kits')&&!['create','edit'].includes(options.operation)||consumer==='asistente'&&(options.operation!=='create'||!['product','labor','all'].includes(options.itemType)))throw deny();
    if(consumer==='stock-oficina'&&options.documentId!=='office-stock'||consumer==='ot-correccion'&&(!Number.isInteger(options.rowIndex)||options.rowIndex<0||options.rowIndex>=1000))throw deny();
    return {...options};
  }
  function create({getUser,currentAuthority,quoteProduct,subtle=root.crypto?.subtle,modelHash}){
    if([getUser,currentAuthority,quoteProduct].some(fn=>typeof fn!=='function')||!subtle?.digest||!/^[a-f0-9]{64}$/.test(modelHash))throw TypeError('Falta la autoridad del selector.');
    async function capture({consumer,context,read,signal}){
      const user=getUser(),authority=currentAuthority();
      if(!Object.hasOwn(modules,consumer)||!key(user?.uid)||authority?.allowed!==true||authority.viewing||!key(authority.role)||
        authority.uid!==user.uid||context.authority?.uid!==user.uid||authority.epoch!==context.authority?.epoch)throw deny();
      const options=optionsFor(consumer,context.options);
      const [{value:profile},{value:p}]=await Promise.all([read('sv_chat_roles/'+user.uid),read('sv_permisos/'+authority.role)]);
      if(profile?.activo!==true||!key(profile.rol)||authority.role!==profile.rol)throw deny();
      signal.throwIfAborted();
      const permissionModule=consumer==='venta'&&options.operation==='edit'?'detalle':modules[consumer];
      if(getUser()!==user||p?.indiceVersion!==2||!Number.isSafeInteger(p.indiceRevision)||p.indiceRevision<0||
        authority.revision!==p.indiceRevision||!moduleAllowed(p,permissionModule))throw deny();
      const role=profile.rol,editors=['admin','administrativo'];
      if(['venta','presupuesto','asistente'].includes(consumer)){
        const group=consumer==='venta'?'ventas':'presupuestos',name=options.operation==='edit'?'editar':'crear';
        const defaults=group==='ventas'&&name==='crear'?null:name==='editar'?editors:[...editors,'vendedor','tecnico_vendedor'];
        if(!action(p,role,group,name,defaults)||consumer==='asistente'&&!moduleAllowed(p,'presupuesto'))throw deny();
      }
      if(consumer==='kits'&&!action(p,role,'kits','editar',editors))throw deny();
      if(consumer.startsWith('ot-')&&!action(p,role,'ot','corregirMateriales',editors))throw deny();
      if(consumer==='ot-correccion'&&(role!=='admin'||!moduleAllowed(p,'venta')||!action(p,role,'ventas','editar',['admin'])))throw deny();
      if(consumer==='stock-oficina'&&(!editors.includes(role)||!moduleAllowed(p,'productos')||p.acciones?.stock?.ajustar===false))throw deny();
      const latest=currentAuthority();
      if(latest?.allowed!==true||latest.viewing||latest.uid!==authority.uid||latest.epoch!==authority.epoch||latest.revision!==authority.revision||latest.role!==role)throw deny();
      return {uid:user.uid,role,options,identityOnly:consumer==='stock-oficina',
        snapshot:JSON.stringify([authority.epoch,p.indiceRevision,permissionModule])};
    }
    async function verifyProduct({consumer,scope,productKey,original,checkedAt,read,signal}){
      const productType=labor(original)?'labor':'product';
      if(!active(original)||(['stock-oficina','ot-adicional','ot-correccion'].includes(consumer)&&productType==='labor')||
        (scope.options.itemType&&scope.options.itemType!=='all'&&scope.options.itemType!==productType))throw error('UNAVAILABLE','El producto ya no está disponible.');
      const kind=identity(original,productKey),lane='sv_product_picker_search/v1';
      const [groupKey,{value:config}]=await Promise.all([digest(subtle,kind),read(lane+'/config')]);
      if(config?.ready!==true||config.schema!==1||config.modelHash!==modelHash||!key(config.generation))throw error('NOT_READY','La búsqueda todavía no está disponible.');
      const [{value:projection},{value:group}]=await Promise.all([
        read(lane+'/rows/'+productKey),read(lane+'/identities/'+groupKey,{query:{limitToFirst:3}})
      ]);
      if(projection?.productKey!==productKey||projection.active!==true)throw error('REVIEW','Volvé a buscar el producto.');
      const ids=Object.keys(group||{});
      if(ids.length<1||ids.length>=3||group[productKey]!==true||ids.some(id=>!key(id)||group[id]!==true))throw error('REVIEW','Volvé a buscar el producto. Su referencia todavía requiere revisión.');
      const aliases=ids.filter(id=>id!==productKey);
      if(aliases.length){
        const records=await Promise.all(aliases.map(id=>read('sisventas/productos/'+id)));
        if(records.some(({value},i)=>!value||identity(value,aliases[i])!==kind))throw error('REVIEW','La identidad del producto cambió.');
        const canonical=ids.filter(id=>id.startsWith('prod_'));
        if(canonical.length!==1||canonical[0]!==productKey)throw error('REVIEW','Hay más de una referencia. Elegí el producto canónico en la búsqueda.');
      }
      const code=String(original.codigo||'');
      if(!productKey.startsWith('prod_')&&(!code||code!==code.trim().toUpperCase()))throw error('REVIEW','La referencia anterior requiere una selección canónica.');
      const result={selection:{productKey},code:String(original.codigo||original.cod||original.id||productKey),
        name:String(original.nombre||original.descripcion||original.codigo||''),unit:String(original.unidad||'Unidad'),quote:null,checkedAt};
      let rateContext;
      if(!scope.identityOnly){
        const [{value:tipoCambioConfig},{value:preferences}]=await Promise.all([read('sisventas/config/tipoCambio'),read('sisventas/config/preferencias')]);
        rateContext=[tipoCambioConfig,preferences];
        let priced;
        try{priced=quoteProduct(original,{tipoCambioConfig,preferences,legacyExchangeRate:null},{allowLabor:!consumer.startsWith('ot-'),requirePrice:consumer!=='kits',requireCost:consumer==='kits'});}
        catch(_){throw error('PRICE','No se pudo verificar el precio o costo del producto.');}
        if(consumer==='kits')result.quote={amount:priced.unitCostARS,currency:'ARS',basis:'unit-cost'};
        else {
          const currency=scope.options.currency,convert=currency!==priced.quoteCurrency;
          const amount=!convert?priced.quoteAmount:currency==='ARS'?priced.unitPriceARS:priced.quoteAmount/priced.exchangeRate;
          if(!Number.isFinite(amount)||amount<0||convert&&(!(priced.exchangeRate>0)||!['oficial','blue','mep','venta'].includes(priced.exchangeRateKind)))throw error('PRICE','No se pudo verificar el precio.');
          result.quote={amount,currency,basis:'unit-sale',...(convert?{rate:priced.exchangeRate,rateKind:priced.exchangeRateKind}:{})};
        }
        if(['venta','presupuesto','asistente'].includes(consumer))result.incorporation={itemType:productType,
          cost:priced.costKnown===true?{state:'known',unitARS:priced.unitCostARS,version:1,origin:'catalogo_verificado'}:{state:'pending'}};
      }
      const [{value:configAfter},...latestRate]=await Promise.all([read(lane+'/config'),...(rateContext?
        [read('sisventas/config/tipoCambio'),read('sisventas/config/preferencias')]:[])]);
      if(canonical(configAfter)!==canonical(config))throw error('CHANGED','La búsqueda cambió. Volvé a abrirla.');
      if(rateContext&&canonical(latestRate.map(entry=>entry.value))!==canonical(rateContext))throw error('CHANGED','Cambió la cotización. Volvé a seleccionar.');
      signal.throwIfAborted();
      return result;
    }
    return Object.freeze({capture,verifyProduct});
  }
  if(typeof module==='object'&&module.exports)module.exports={create,fields,bindSale};
  else root.SVProductPickerDirectFacts={create,fields,bindSale};
})(typeof globalThis==='object'?globalThis:this);
