(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1.js'):root.SVCommercialMoney,typeof module==='object'&&module.exports?require('./sale-economics-model.v1.js'):root.SVSaleEconomicsModel);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVSaleWriter=api.create(root);})(typeof window==='object'?window:null,function(Money,Economics){
 'use strict';
 const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
 const itemPrice=Economics.itemPrice;
 const protectedFields=['pagos','totalPagado','factura','facturas','comisionGenerada','comisionesGeneradas','comisionHabilitada','comisionados','empleado','empleadoUid','comisionadoPrincipalUid','comisionadoSecundarioUid'];
 const calculate=Economics.calculate;
 function create(root){
  function prepare(record,baseline,stockContext,{preserveOriginalItems=false,productPoints}={}){
   if(!record||typeof record!=='object'||Array.isArray(record))throw Error('La venta no es válida.');
   if(record._svPagedSummary||record._svPagedCollectionRecord||record._svPageRow||baseline?._svPagedSummary||baseline?._svPagedCollectionRecord)throw Error('Abrí la ficha completa antes de guardar una venta.');
   if(!root.SVSaleCosts)throw Error('Recargá la aplicación antes de guardar la venta.');
   let next=clone(record);
   // Commercial OT corrections retain unchanged historical rows byte-for-byte.
   // This is presentation/cost preservation, never authority: the gateway still
   // checks both originals, economics and the closed-OT delta independently.
   const marked=row=>/^mfix_[a-f0-9]{32}$/.test(row?.correccionMaterialId||'')&&typeof row.correccionMaterialOTKey==='string';
   const retained=new Map();
   if(preserveOriginalItems&&(!baseline||!Array.isArray(record.items)||!Array.isArray(baseline.items)||record.items.length<baseline.items.length||baseline.items.some((row,i)=>JSON.stringify(row)!==JSON.stringify(record.items[i]))))throw Error('La corrección conserva los productos originales de la venta.');
   if(baseline&&(preserveOriginalItems||[...Object.values(record.items||{}),...Object.values(baseline.items||{})].some(marked))){
    const old=Object.values(baseline.items||{}),used=new Set();
    for(const [key,row]of Object.entries(record.items||{})){const index=old.findIndex((prior,i)=>!used.has(i)&&JSON.stringify(prior)===JSON.stringify(row));if(index>=0){used.add(index);retained.set(key,clone(old[index]));}}
   }
   if(!baseline){
    next={moneda:'ARS',monedaOperativa:'ARS',pagos:[],totalPagado:0,estadoPago:'pendiente_pago',...next};
    const normalize=item=>{
     const qty=Number(item.qty??item.cantidad??1),punit=itemPrice(item),disc=Number(item.disc??item.descuento??0);
     if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(punit)||!Number.isFinite(disc)||disc<0||disc>100)throw Error('Revisá cantidad, precio y descuento de la venta.');
     const sub=Number(item.sub??Math.round(qty*punit*(1-disc/100)*100)/100);
     if(!Number.isFinite(sub))throw Error('El subtotal del ítem no es válido.');
     return {...item,qty,punit,disc,sub};
    };
    if(Array.isArray(next.items))next.items=next.items.map(normalize);
    else if(next.items&&typeof next.items==='object')next.items=Object.fromEntries(Object.entries(next.items).map(([key,item])=>[key,normalize(item)]));
   }
   if(baseline){
    next=root.SVCommercialDocument.preserve(next,baseline);
    for(const key of protectedFields){
     const configurable=['comisionHabilitada','comisionados','empleado','empleadoUid','comisionadoPrincipalUid','comisionadoSecundarioUid'].includes(key);
     if(configurable&&root.tienePermiso?.('ventas.configurarComision')===true)continue;
     if(Object.hasOwn(baseline,key))next[key]=clone(baseline[key]);else delete next[key];
    }
   }
   if(Object.hasOwn(next,'items'))next=root.SVSaleCosts.prepare(next,baseline,stockContext,{productPoints});
   else if(!baseline)throw Error('La venta necesita ítems con costo.');
   const economics=value=>JSON.stringify({items:Object.values(value?.items||{}).map(i=>[i.qty??i.cantidad,i.punit??i.precio??i.precioUnitario,i.disc??i.descuento]),general:value?.descuentoGeneral??value?.descuentoPct??value?.porcentajeDescuento??0,conIva:value?.conIva});
   if(Object.hasOwn(next,'items')&&(!baseline||economics({...baseline,...next})!==economics(baseline)))next=calculate(next,baseline);
   if(!baseline){next.ventaFormatoVersion=1;if(!next.creadorOriginalUid&&!next.creadorOriginalNombre&&root.SVCommercialOwnership?.stamp)next=root.SVCommercialOwnership.stamp(next);}
   root.garantiaSnapshotVenta?.(next);
   for(const [key,row]of retained)if(next.items&&Object.hasOwn(next.items,key))next.items[key]=row;
   // El servicio de adicionales reconstruye el unitario desde el total.
   // Igualar sólo el ruido binario del cociente, nunca diferencias comerciales.
   if(!baseline||preserveOriginalItems)for(const [key,row] of Object.entries(next.items||{})){
    if(retained.has(key)||row.adicionalOT!==true||!(row.qty>0)||!Number.isFinite(row.costoTotalCompra))continue;
    const unitFromTotal=row.costoTotalCompra/row.qty;
    if(!Number.isFinite(unitFromTotal)||unitFromTotal<0||Money.product(unitFromTotal,row.qty)!==row.costoTotalCompra)continue;
    for(const field of ['costoUnitarioCompra','costoUnitarioPresupuestado']){
     const unit=row[field];
     if(Number.isFinite(unit)&&unit>=0&&Math.abs(unit-unitFromTotal)<=Number.EPSILON*Math.max(unit,unitFromTotal)
       &&Money.product(unit,row.qty)===row.costoTotalCompra)row[field]=unitFromTotal;
    }
   }
   if(preserveOriginalItems)for(const key of Object.keys(next.items||{}))if(!retained.has(key)){delete next.items[key].garantiaConfig;delete next.items[key].garantiaLinea;}
   return next;
  }
  function session(){const uid=root.currentUserUid,role=root.currentRole,auth=root.fbAuth,user=auth?.currentUser,db=root.fbDB,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch;const check=()=>{if(!uid||!role||root._impersonacionOriginal||auth&&(!user||user.uid!==uid)||uid!==root.currentUserUid||role!==root.currentRole||auth!==root.fbAuth||user!==root.fbAuth?.currentUser||db!==root.fbDB||revision!==root.PERMISOS_ROLES?.[role]?.indiceRevision||epoch!==root._svOperacionesSesionEpoch)throw Error('La sesión cambió o se modificó el contexto. Volvé a abrir la venta.');};check();return check;}
  // Todos los documentos comerciales terminan aquí. Los vínculos se confirman
  // en la misma escritura existente; no se separan venta, OT y presupuesto.
  async function commit({record,baseline,key,related={},relatedBaselines={},basePath='',partial=false,transaction,confirmLocal=false,readOriginal,purpose,productPoints}={}){
   const check=session(),stockContext=await root.SVStockPurchaseCosts?.load(root,record,baseline,{productPoints});check();const next=prepare(record,baseline,stockContext,{preserveOriginalItems:['ot-additional-products','ot-additional-installed'].includes(purpose),productPoints});check();
   const localContext=confirmLocal?root.SVCommercialOwnership?.captureWriteContext?.('ventas'):null;
   if(transaction){
    const result=await root.fbRunTransaction(transaction.ref,current=>{check();return transaction.apply(current,clone(next));});check();return result;
   }
   if(!key||/[.#$\[\]/]/.test(key))throw Error('Falta la clave válida de la venta.');
   const collection=root.FB_PATHS?.ventas||'sisventas/ventas';
   const path=(basePath==='sisventas'?collection.replace(/^sisventas\//,''):collection)+ '/' + key;
   const updates=clone(related);
   for(const p of Object.keys(updates))if(p===path||p.startsWith(path+'/')||path.startsWith(p+'/'))throw Error('La venta no puede escribirse dos veces en la misma operación.');
   const data=clone(next);delete data.fbKey;
   const correction=partial&&baseline&&Object.entries(relatedBaselines||{}).some(([p,ot])=>/^sisventas\/ordenes_trabajo\/[^/]+$/.test(p)&&Object.hasOwn(related,p+'/materiales')&&['completada','completado','finalizada','finalizado','con_observaciones','cerrada','cerrado','terminada','terminado'].includes(String(ot?.estado||'').toLowerCase()))&&[...Object.values(record.items||{}),...Object.values(baseline.items||{})].some(row=>/^mfix_[a-f0-9]{32}$/.test(row?.correccionMaterialId||''));
   if(correction||['ot-additional-products','ot-additional-installed'].includes(purpose)){const allowed=new Set(['items','subtotal','iva','total','descuento','audit']);for(const field of Object.keys(data))if(!allowed.has(field)){if(JSON.stringify(data[field])!==JSON.stringify(baseline[field]))throw Error('La corrección no puede cambiar otros datos de la venta.');delete data[field];}}
   if(partial){for(const [field,value]of Object.entries(data))updates[path+'/'+field]=value;}
   else updates[path]=data;
   if(typeof root.SVLaborWrites?.atomic!=='function')throw Error('No está listo el guardado protegido de la venta.');
   const absolute=Object.fromEntries(Object.entries(updates).map(([p,value])=>[[basePath,p].filter(Boolean).join('/'),value]));
   const salePath=collection+'/'+key,paths=[salePath];
   // Los vínculos no financieros conservan la escritura autorizada del origen;
   // no se exige leer notificaciones privadas para poder crear una venta.
   for(const p of Object.keys(absolute))if(root.SVLaborWrites.intersects?.(p)||/^sisventas\/reclamos\/[^/]+(?:\/|$)/.test(p)){const scoped=p.split('/').slice(0,3).join('/');if(!paths.includes(scoped))paths.push(scoped);}
   if(!relatedBaselines||typeof relatedBaselines!=='object'||Array.isArray(relatedBaselines))throw Error('Falta verificar los registros vinculados.');
   for(const p of Object.keys(relatedBaselines)){
    if(!/^sisventas\/(?:reclamos|ordenes_trabajo)\/[^/.#$\[\]\x00-\x1f\x7f]+$/.test(p)||!relatedBaselines[p]||typeof relatedBaselines[p]!=='object'||Array.isArray(relatedBaselines[p]))throw Error('La referencia vinculada no es válida.');
    if(!paths.includes(p))paths.push(p);
   }
   const equal=root.SVGuardedWrites?.equal||((a,b)=>JSON.stringify(a)===JSON.stringify(b));
   const clean=value=>{const out=clone(value);if(out)delete out.fbKey;return out;};
   let reused=false;
   check();const result=await root.SVLaborWrites.atomic({paths,readOriginal,purpose,build:values=>{
    check();const current=values[salePath];
    for(const p of Object.keys(relatedBaselines))if(!equal(clean(values[p]),clean(relatedBaselines[p])))throw Error('El reclamo o la OT cambió. Volvé a abrir la resolución para revisarlos.');
    if(baseline){if(!equal(clean(current),clean(baseline)))throw Error('La venta cambió. Volvé a abrirla antes de guardar.');}
    else if(current){if(equal(clean(current),data)){reused=true;return undefined;}throw Error('La venta ya existe; no se sobrescribió.');}
    return absolute;
   }});check();if(!result?.committed&&!reused)throw Error('No se confirmó el guardado de la venta.');
   if(localContext&&typeof root.SVCommercialOwnership?.confirmWrite==='function')root.SVCommercialOwnership.confirmWrite('ventas',{...next,fbKey:key},localContext);
   else root.SVCommercialOwnership?.refresh?.('ventas');
   return {...next,fbKey:key};
  }
  async function save(record,baseline,{productPoints}={}){
   const check=session(),key=record?.fbKey;
   let current;
   if(key){const prepared=await root.SVCommercialOwnership.prepare('ventas',key,baseline);check();current=prepared.record;baseline=prepared.baseline||current;}
   const stockContext=await root.SVStockPurchaseCosts?.load(root,record,baseline,{productPoints});check();const next=prepare(record,baseline,stockContext,{productPoints});check();
   if(key){
    if(!baseline||!root.SVGuardedWrites)throw Error('No está listo el guardado protegido de la venta.');
    // La preparación puede incorporar eventos de otro operador.
    if(record.ventaEditada&&Array.isArray(next.audit)&&current?.audit&&root.SVGuardedWrites.equal){
     const existing=Object.values(current.audit);
     if(!root.SVGuardedWrites.equal(existing,next.audit.slice(0,existing.length)))throw Error('Cambió la auditoría de la venta. Volvé a abrirla antes de guardar.');
    }
    const saved=await root.SVGuardedWrites.save((root.FB_PATHS?.ventas||'sisventas/ventas')+'/'+key,baseline,next,true,{saleOriginal:current});check();root.SVCommercialOwnership?.refresh?.('ventas');return {...saved,fbKey:key};
   }
   const ref=root.fbPush(root.fbRef(root.fbDB,root.FB_PATHS?.ventas||'sisventas/ventas'));
   return commit({record:next,key:ref.key,productPoints});
  }
  return Object.freeze({prepare,commit,save,calculate});
 }
 return Object.freeze({create,protectedFields,calculate});
});
