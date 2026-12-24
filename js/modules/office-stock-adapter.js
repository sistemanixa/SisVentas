(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVStockCatalogJoin=api;
})(typeof window==='object'?window:globalThis,function(){
  'use strict';
  function join(rows, catalog, isService){
    if(typeof isService!=='function')throw Error('Falta el criterio de productos y servicios.');
    const byKey=new Map();
    for(const product of Object.values(catalog??{})){
      if(!product?.fbKey)continue;
      byKey.set(product.fbKey,byKey.has(product.fbKey)?null:product);
    }
    return rows.map(row=>{
      if(row.invalid)return row;
      const product=byKey.get(row.key);
      if(!product||product.eliminado===true||isService(product))return row;
      const code=product.codigo||product.cod||row.code;
      if(row.code!==row.key&&String(row.code)!==String(code))return row;
      const inactive=product.activo===false||product.estado==='inactivo';
      return {...row,productKey:row.key,code:String(code),
        name:String(product.nombre||product.descripcion||row.name),
        unitLabel:String(product.unidad||row.unitLabel||'Sin unidad confirmada'),
        photo:typeof product.imagenUrl==='string'&&/^(?:https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(product.imagenUrl)?product.imagenUrl:'',
        review:false,canZero:inactive};
    });
  }
  return {join};
});


(function(root){'use strict';
const saving=new WeakMap();
let writer;
function install({update,ref}){
 if(!writer&&typeof update==='function'&&typeof ref==='function')writer=(db,patch)=>update(ref(db),patch);
}
function create(){
 const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,epoch=root._svOperacionesSesionEpoch||0;
 const db=root.fbDB,auth=root.fbAuth,app=root.fbApp;
 const snapshot=()=>[db?.app?.options?.databaseURL,app?.options?.databaseURL,root.PERMISOS_ROLES?.[role]?.indiceRevision,root.SISVENTAS_FUNCTIONS?.cotizadorProveedor];
 const scope=snapshot();
 const sameScope=()=>root.fbDB===db&&root.fbAuth===auth&&root.fbApp===app&&snapshot().every((v,i)=>v===scope[i]);
 function session(){return{uid:root.currentUserUid,role:root.currentRole,revision:root._svOperacionesSesionEpoch||0,active:sameScope()&&root.fbAuth?.currentUser===user&&user?.uid===uid&&root.currentUserUid===uid&&root.currentRole===role&&(root._svOperacionesSesionEpoch||0)===epoch,viewAs:!!root._impersonacionOriginal,allowed:root.permisoModulo?.('stockoficina')===true&&root.tienePermiso?.('stock.ajustar')===true};}
 function check(){const s=session();if(!s.active||s.viewAs||!s.allowed||!['admin','administrativo'].includes(s.role))throw Error('La sesión o los permisos cambiaron.');}
 function readError(response,cause){
   const status=response?.status;
   const message=status===401?'La sesión venció. Volvé a iniciar sesión.':
     status===403?'No tenés permiso para consultar el stock de oficina.':
     cause?.name==='TimeoutError'?'La consulta de stock demoró demasiado. Volvé a intentar.':
     !response?'No se pudo consultar el stock. Revisá tu conexión.':
     !response.ok?'El servicio de stock no pudo completar la consulta. Volvé a intentar.':
     'No se pudo cargar el stock de oficina. La respuesta llegó incompleta o en un formato no válido.';
   return Object.assign(new Error(message,{cause}),{status,code:cause?.code||'SV_OFFICE_READ'});
 }
 // Installed only after the matching rules are verified. No HTTP retry on denial.
 const sdkDB=root.fbDB,sdkRevision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
 const direct=root.SISVENTAS_FUNCTIONS?.officeStockSDK===1;
 const snapshots=new Map(),stock='sisventas/inventario_operativo/',mirror='sisventas/compras_resumen/inventario_operativo/';
 const stockKey=k=>typeof k==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
 function checkSDK(){
  check();
  if(root.fbDB!==sdkDB||sdkRevision!==root.PERMISOS_ROLES?.[role]?.indiceRevision||root.permisoModulo('productos')!==true||root.SISVENTAS_FUNCTIONS?.officeStockSDK!==1)throw Error('Volvé a abrir Stock de oficina.');
 }
 async function readSDK(path){
  checkSDK();const value=(await root.fbGet(root.fbRef(sdkDB,path))).val();checkSDK();return value;
 }
 const stockSummary=v=>v==null?null:{general:v.general,reservado:v.reservado??null,revision:v._svReadRevision??0};
 async function stockSDK(action,body){
  const model=root.SVOfficeStockAdjustment;
  if(action==='listar'){
   const [values]=await Promise.all([readSDK(mirror.slice(0,-1)),
    loadedCatalog()?null:root.svEsperarCatalogoSelectorAnterior?.()]);
   checkSDK();
   const rows=[];
   for(const [key,v] of Object.entries(values||{})){
    if(!stockKey(key)||key==='_svCoverage'||!v)continue;
    let invalid=false;
    try{model.quantity(v.general);model.quantity(v.reservado??0)}catch{invalid=true}
    if(!invalid&&!Number(v.general)&&!Number(v.reservado))continue;
    rows.push({key,productKey:null,code:String(v.codigo||key),name:String(v.descripcion||'Stock por revisar'),unitLabel:v.unidad||'',photo:'',review:true,invalid,inventory:invalid?null:stockSummary(v)});
   }
   rows.sort((a,b)=>(b.inventory?.general??-1)-(a.inventory?.general??-1)||a.key.localeCompare(b.key));
   return{rows,cursor:null,complete:true,ready:true};
  }
  const key=body.productKey;
  if(!stockKey(key))throw Error('Revisá el producto.');
  if(action==='historial'){
   const records=await readSDK(stock+key+'/ajustesConteo');
   return{rows:Object.values(records||{}).filter(v=>v.tipo==='conteo_oficina').map(v=>({anterior:v.anteriorDesconocida?null:v.cantidadAnterior,nueva:v.cantidadContada,usuario:v.usuario||v.usuarioUid,observacion:v.motivo,ts:v.fecha})).sort((a,b)=>b.ts-a.ts).slice(0,50)};
  }
  const [product,original]=await Promise.all([readSDK('sisventas/productos/'+key),readSDK(stock+key)]);
  if(!product||product.eliminado||product.activo===false||product.estado==="inactivo"||!root.esProductoManoDeObra||root.esProductoManoDeObra(product))throw Error('Revisá la ficha del producto.');
  const aliases=[...new Set([product.id,product.codigo,product.cod].filter(k=>k&&k!==key))];
  if(aliases.some(k=>!stockKey(k))||(await Promise.all(aliases.map(k=>readSDK(stock+k)))).some(v=>v!=null))throw Error('Revisá la referencia de stock antes de contar.');
  if(original)model.quantity(original.general);
  checkSDK();
  const expectedHash=root.crypto.randomUUID();
  snapshots.set(key,{expectedHash,original,product});
  return{productKey:key,inventory:stockSummary(original),expectedHash};
 }
 async function saveSDK(body){
  checkSDK();root.SVLaborWriteRecovery?.assertAvailable?.();
  const key=body.productKey,s=snapshots.get(key);
  if(!s||s.expectedHash!==body.expectedHash||s.busy)throw Error('Volvé a consultar el stock.');
  const {original,product}=s;
  const plan=root.SVOfficeStockAdjustment.plan(original,{...body,expected:original},{uid,role,name:uid,active:true,allowed:true},Date.now(),product);
  const inventory=plan.inventory,entry=inventory.ajustesConteo[body.id],updates={};
  if(plan.replayed)throw Error('El conteo ya fue registrado.');
  inventory._svReadRevision=(original?._svReadRevision??0)+1;
  for(const prefix of [stock,mirror]){
   const path=prefix+key+'/';
   updates[path+'general']=inventory.general;
   updates[path+'_svReadRevision']=inventory._svReadRevision;
   updates[path+'_svReadOperation']=body.id;
  }
  updates[stock+key+'/ajustesConteo/'+body.id]={...entry,fecha:{'.sv':'timestamp'}};
  if(!writer)throw Error('Actualizá la aplicación para habilitar el conteo directo.');
  if(root.navigator?.onLine===false)throw Error('Sin conexión. Volvé a conectarte antes de contar.');
  s.busy=true;
  try{await writer(sdkDB,updates)}
  catch(error){check();throw Error(/permission[ _-]?denied/i.test(String(error.code)+' '+error.message)?'No se guardó. Revisá permisos y actualizá el stock antes de repetir.':'Verificá el historial antes de volver a contar.')}
  finally{s.busy=false}
  checkSDK();snapshots.delete(key);return{committed:true,inventory:stockSummary(inventory)};
 }
 async function request(action,body){check();if(direct)return stockSDK(action,body);const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');if(!base)throw Object.assign(Error('No está disponible Stock de oficina.'),{svLaborAttempted:false});const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'});check();let response,data;try{response=await root.fetch(base+'/stock-oficina/'+action,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(action==='ajustar'?90000:20000)});data=await response.json();}
 catch(e){check();if(action==='ajustar')throw e;throw readError(response,e);}
 check();
 if(action!=='ajustar'){
   if(response.status>=500||response.status===401||response.status===403)throw readError(response,data);
   if(!data||typeof data.ok!=='boolean'||(data.ok&&['listar','historial'].includes(action)&&!Array.isArray(data.rows)))throw readError(response);
 }
 if(action==='ajustar'&&response.ok&&data?.ok===true&&(data.committed!==true||data.operationId!==body.id))
   throw Error('No se pudo verificar el mismo conteo. Consultá el guardado antes de repetir.');
 if(!response.ok||data.ok!==true)throw Object.assign(Error(data.mensaje||'No se pudo completar la consulta.'),{code:data.code,...(data.svLaborAttempted===false?{svLaborAttempted:false}:{})});return data;}
 async function provenance(row){
 check();const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);if(!valid(row.key)||!valid(row.productKey||row.key)||row.review)throw Error('Primero hay que identificar el producto de este registro.');
 const adjustments=await request('historial',{productKey:row.productKey||row.key});check();const result={adjustments:adjustments.rows||[],purchases:[],notice:'Estos registros no permiten atribuir todas las unidades disponibles a una compra concreta.',purchaseNotice:''};
 if(!root.fbDB||!root.fbGet||!root.fbRef){result.purchaseNotice='No está disponible la consulta de compras vinculadas.';return result;}
 const read=async path=>{check();const value=(await root.fbGet(root.fbRef(root.fbDB,path))).val();check();return value;};
 try{const ref=await read('sisventas/inventario_operativo/'+row.key+'/costoReferenciaStock');if(!ref||typeof ref!=='object'||!valid(ref.order)){result.purchaseNotice='No hay una compra de referencia registrada.';return result;}
 if(root.permisoModulo?.('ordenes')!==true||root.permisoModulo?.('balancecompra')!==true){result.purchaseNotice='Tu rol no permite consultar la compra vinculada.';return result;}
 const order=await read('sisventas/ordenes/'+ref.order);if(root.permisoModulo?.('ordenes')!==true||root.permisoModulo?.('balancecompra')!==true)throw Error('Los permisos cambiaron.');if(!order){result.purchaseNotice='La compra de referencia ya no está disponible.';return result;}
 const matches=item=>item&&((item.productoKey&&item.productoKey===(row.productKey||row.key))||(!item.productoKey&&String(item.codigo||'').trim()===String(row.code||'').trim()&&!!row.code));
 const receipts=Object.values(order.recepciones||{}).filter(r=>r&&ref.receipt&&r.id===ref.receipt),items=receipts.length===1&&!order.ventaId&&!order.ventaFbKey?receipts.flatMap(r=>Object.values(r.items||{}).filter(item=>matches(item)&&item.destino!=='venta'&&Number.isFinite(Number(item.cantidad))&&Number(item.cantidad)>0).map(item=>({quantity:item.cantidad,date:r.fecha||'',stamp:r.ts||null}))):[];
 if(items.length){result.purchases.push({key:ref.order,number:String(order.numero||ref.number||'Compra vinculada'),provider:String(order.proveedor||''),receipts:items});result.purchaseNotice='Última recepción vinculada. No representa necesariamente todo el stock disponible.';}
 else if(Object.values(order.items||{}).some(matches)){result.purchases.push({key:ref.order,number:String(order.numero||ref.number||'Compra vinculada'),provider:String(order.proveedor||''),receipts:[]});result.purchaseNotice='Compra usada como referencia de costo; no hay una recepción vinculada verificable.';}
 else result.purchaseNotice='La referencia guardada no coincide con los productos de esa compra.';
 }catch(error){check();result.purchaseNotice='No se pudo consultar la compra vinculada. '+(error.code==='PERMISSION_DENIED'?'Tu rol no autoriza esa lectura.':'Volvé a intentar.');}check();return result;
 }
 const rawRows=new Map();
 let listRevision=0;
 function loadedCatalog(){
   const catalog=root.prodData;
   return root.SVDataReadiness?.status(['productos']).ready&&catalog&&Object.keys(catalog).length&&typeof root.esProductoManoDeObra==='function'?catalog:null;
 }
 function redecorate(rows){
   const catalog=loadedCatalog();
   if(!catalog)return rows;
   const pending=rows.filter(row=>rawRows.has(row.key)).map(row=>({...rawRows.get(row.key),inventory:row.inventory}));
   const enriched=new Map(root.SVStockCatalogJoin.join(pending,catalog,root.esProductoManoDeObra).map(row=>[row.key,row]));
   return rows.map(row=>enriched.get(row.key)||row);
 }
 async function list({cursor,limit}){
   const revision=++listRevision,compact=!!loadedCatalog();
   const data=await request('listar',compact?{cursor,limit,compact:true}:{cursor,limit});
   if(revision!==listRevision)throw Error('La consulta de stock fue reemplazada.');
   if(!cursor)rawRows.clear();
   for(const row of data.rows)if(direct||compact||row.productKey===row.key){
     rawRows.set(row.key,{...row,productKey:null,photo:'',review:true,canZero:false});
   }
   return {...data,rows:redecorate(data.rows)};
 }
 function onCatalogChange(callback){
   document.addEventListener('sisventas:stock-catalog-changed',callback);
   return ()=>document.removeEventListener('sisventas:stock-catalog-changed',callback);
 }
 async function submit(command,recovery){
  check();
  if(recovery!==root.SVLaborWriteRecovery||!root.SVLaborWrites?.hash)throw Object.assign(Error('El guardado seguro no está listo.'),{svLaborAttempted:false});
  recovery.assertAvailable();
  const digest=await root.SVLaborWrites.hash(command);check();
  if(recovery!==root.SVLaborWriteRecovery)throw Object.assign(Error('La sesión cambió.'),{svLaborAttempted:false});
  return recovery.execute({uid,id:command.id,digest},()=>request('ajustar',command),check);
 }
 function save(body){if(direct)return saveSDK(body);
  try{check();}catch(error){return Promise.reject(error);}
  const command={id:body.id,productKey:body.productKey,quantity:body.quantity,reason:body.reason,expectedHash:body.expectedHash};
  const recovery=root.SVLaborWriteRecovery;
  if(!recovery?.execute)return Promise.reject(Object.assign(Error("El guardado seguro no está listo."),{svLaborAttempted:false}));
  const activeSave=saving.get(recovery);
  if(activeSave){
   if(activeSave.owner===save&&Object.keys(command).every(k=>Object.is(command[k],activeSave.command[k])))return activeSave.promise;
   return Promise.reject(Object.assign(Error('Hay un conteo en curso. Verificá el guardado antes de continuar.'),{svLaborAttempted:false}));
  }
  const promise=Promise.resolve().then(()=>submit(command,recovery)).finally(()=>{saving.delete(recovery);});
  saving.set(recovery,{owner:save,command,promise});return promise;
 }
 return{session,provenance,redecorate,onCatalogChange,openPurchase:async key=>{check();if(!/^[A-Za-z0-9_-]{1,128}$/.test(key)||root.permisoModulo?.('ordenes')!==true||root.permisoModulo?.('balancecompra')!==true)throw Error('No tenés permiso para abrir esta compra.');if(!root.SisVentasCompras?.openOrder)throw Error('No está disponible el detalle de Compras.');await root.SisVentasCompras.openOrder(key);check();},list,detail:productKey=>request('detalle',{productKey}),history:async productKey=>(await request('historial',{productKey})).rows,save};
}
root.SVOfficeStockAdapter=Object.freeze({create,install});
})(window);
