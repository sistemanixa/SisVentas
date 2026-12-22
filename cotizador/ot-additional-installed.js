'use strict';
const {digest}=require('./labor-guard'),Policy=require('./ot-lifecycle-policy'),Index=require('./record-list-model'),Model=require('./ot-delivery-model'),{normalizeRtdb}=require('./payment-membership-index');
const fail=(statusCode,message,code='SV_OT_DELIVERY_NOT_READY')=>Object.assign(Error(message),{statusCode,code});
const Lifecycle=require('./ot-lifecycle-model');
const purpose='ot-additional-installed';
function identityFor(actor,body,access){
 const plan=require('./ot-additional-products-policy').describe({...body,purpose:'ot-additional-products'});
 const otKey=plan.ot.split('/')[2],saleKey=plan.sale.split('/')[2];
 if(!Model.key(body.id))throw fail(400,'Identificador inválido.');
 return {mode:'user',operation:'ot-lifecycle',otLifecycle:Policy.issue({uid:actor.uid,otKey,saleKey,operationId:body.id,kind:'delivery',...access})};
}
async function install({scope,store,verified,updates,enabled,commercialPages,now=Date.now}){
 const actor=scope.actor,identity={uid:actor.uid,claims:actor.claims},path=verified.otPath,current=verified.ot,salePath=verified.salePath;
 const otKey=path.split('/')[2],start=(current.materiales||[]).length;
 const proposed=updates[path+'/materiales'];
 if(current.items?.length&&!start)throw fail(409,'La OT requiere conciliar los materiales anteriores.');
 const body={id:actor.opId,otKey,changes:{entregas:proposed.slice(start).map((m,i)=>({index:start+i,cantidad:m.qty}))}};
 async function protocol(read){
  const [labor,operational,records]=await Promise.all(['sv_labor_config','sv_operational_read_config','sv_record_list_config'].map(read)),proof=await store.verifyOTDeliveryFence?.();
  // Delivery uses the deployed operational writer and its certified OT index.
  // It does not require enabling unrelated financial/history writers.
  if(!enabled||labor?.otLifecycleVersion!==1||[labor,operational,records].some(c=>c?.schema!==1||c.ready!==true)||typeof operational.generation!=='string'||!operational.generation||proof?.verified!==true||proof.schema!==1||proof.canonicalOT!==true||proof.inventory!==true||!/^[a-f0-9]{64}$/.test(proof.rulesDigest||''))throw fail(503,'La entrega requiere el protocolo conjunto de OT y stock verificado.');
  let pages=null;
  if(commercialPages){const [config,coverage]=await Promise.all(['sv_commercial_pages_config','sv_commercial_pages/v1/coverage'].map(read));if(config?.schema!==1||config.ready!==true||typeof config.generation!=='string'||!config.generation||coverage?.schema!==1||coverage.ready!==true||coverage.generation!==config.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<0)throw fail(503,'El listado comercial todavía no está preparado.');pages={config,coverage};}
  return{labor,operational,records,proof,pages};
 }
 async function authority(identity,read){if(!identity?.uid||identity.claims?.uid!==identity.uid||identity.viewing)throw fail(403,'Sesión requerida.');const profile=await read('sv_chat_roles/'+identity.uid),cfg=await read('sv_permisos/'+profile?.rol),reset=await read('sv_access_resets/'+identity.uid);const context=Policy.authority(profile,cfg,'delivery');Policy.authority(profile,cfg,'custody');if(identity.claims.svPasswordChangeRequired||reset?.required||reset?.version!=null&&reset.version!==identity.claims.svAccessVersion)throw fail(403,'Actualizá tu acceso.');return{...context,profile};}

 const read=p=>scope.get(p);
 const [activation,auth]=await Promise.all([protocol(read),authority(identity,read)]);
 if(activation.labor.otDeliveryStockVersion===1||auth.permissionDigest!==actor.permissionDigest)throw fail(409,'Revisá la versión del stock y los permisos antes de instalar.');
   const tracked=new Map(),pendingReads=new Map(),queries=[],pendingQueries=new Map(),resolvedCodes=new Map();
   async function track(p){if(!pendingReads.has(p))pendingReads.set(p,(async()=>{const v=await scope.get(p);tracked.set(p,v);return v;})());return pendingReads.get(p);}
   async function query(path,field,value){const id=JSON.stringify([path,field,value]);if(!pendingQueries.has(id))pendingQueries.set(id,(async()=>{const rows=await scope.query(path,field,value);queries.push({path,field,value,rows});return rows;})());return pendingQueries.get(id);}
   async function productKey(row){if(Model.key(row?.productoKey))return row.productoKey;const code=row?.cod||row?.codigo;if(typeof code!=='string'||!code.trim())throw fail(409,'El código del material requiere revisión.');if(resolvedCodes.has(code))return resolvedCodes.get(code);const matches={};for(const field of ['codigo','cod'])for(const [key,value]of Object.entries(await query('sisventas/productos',field,code)||{}))matches[key]=value;const keys=Object.keys(matches);if(keys.length!==1||!Model.key(keys[0]))throw fail(409,'El código de producto falta o es ambiguo.','SV_OT_DELIVERY_PRODUCT');resolvedCodes.set(code,keys[0]);return keys[0];}
   if(!body.changes.entregas.length||body.changes.entregas.length>100)throw fail(400,'Selección de entrega inválida.','SV_OT_DELIVERY_INPUT');
   const seen=new Set(),items=body.changes.entregas.map(e=>{if(!e||Object.keys(e).some(k=>!['index','cantidad'].includes(k))||!Number.isInteger(e.index)||e.index<0||seen.has(e.index)||typeof e.cantidad!=='number'||!Number.isFinite(e.cantidad)||e.cantidad<=0)throw fail(400,'Entrega inválida.','SV_OT_DELIVERY_INPUT');seen.add(e.index);return{index:e.index,qty:e.cantidad};}),resolved=structuredClone({...current,materiales:proposed,audit:updates[path+"/audit"]});
   for(const item of items){if(!Number.isInteger(item.index)||item.index<0||!resolved.materiales?.[item.index])throw fail(400,'Ítem de entrega inválido.','SV_OT_DELIVERY_INPUT');resolved.materiales[item.index].productoKey=await productKey(resolved.materiales[item.index]);}
   const selected=items.map(item=>{const row=resolved.materiales[item.index],allocation=Model.allocation(resolved,row);if(!allocation)throw fail(409,'El destino de entrega requiere revisión.');return{product:row.productoKey,allocation};}),products=[...new Set(selected.map(s=>s.product))],destinations=[...new Set(selected.map(s=>s.allocation))],codes=new Set(),catalog={};
   for(let i=0;i<products.length;i+=6)await Promise.all(products.slice(i,i+6).map(async id=>{const product=await track('sisventas/productos/'+id);if(!product)throw fail(409,'El producto ya no existe.','SV_OT_DELIVERY_PRODUCT');catalog[id]=product;}));
   for(const item of items){const row=resolved.materiales[item.index],product=catalog[row.productoKey];for(const code of [row.cod,row.codigo,product.codigo,product.cod])if(typeof code==='string'&&code)codes.add(code);}
   const matchesProduct=m=>products.includes(m.productoKey)||!Model.key(m.productoKey)&&codes.has(m.cod||m.codigo);
   const indexPath=Index.index+'/ordenes_trabajo',index=await scope.get(indexPath),summaries=Index.parseIndex('ordenes_trabajo',index),originals={};
   // Certified complete summary index locates secondary destinations too. Query
   // primary sales independently so omitted index members cannot become zero.
   // Full rows from these exact queries are compared again before commit.
   const primary=new Map();
   for(const sale of destinations){
    const rows=await query('sisventas/ordenes_trabajo','ventaFbKey',sale);
    for(const [id,row] of Object.entries(rows||{})){
     if(!Object.hasOwn(summaries,id)||row?.ventaFbKey!==sale||primary.has(id))throw fail(503,'La cobertura de OT está incompleta.');
     if(id===body.otKey&&digest(row)!==digest(current))throw fail(409,'La OT cambió.','SV_OT_DELIVERY_CONFLICT');
     primary.set(id,row);
    }
   }
   for(const [id,summary]of Object.entries(summaries)){
    const relevant=destinations.includes(summary.ventaFbKey)||(summary.materiales||[]).some(m=>matchesProduct(m)&&(destinations.includes(Model.allocation(summary,m))||Model.allocation(summary,m)===null));if(!relevant)continue;
    if(Object.keys(originals).length>=500)throw fail(503,'Demasiadas custodias para validar de forma acotada.');const original=primary.has(id)?primary.get(id):await track('sisventas/ordenes_trabajo/'+id);if(!original||digest(normalizeRtdb(Index.summary('ordenes_trabajo',original)))!==digest(normalizeRtdb(summary)))throw fail(503,'El resumen de una custodia requiere revisión.');originals[id]=structuredClone(original);for(const row of originals[id].materiales||[])if(matchesProduct(row)&&!Model.key(row.productoKey))row.productoKey=await productKey(row);
   }
   // Legacy inventory without a revision starts at zero in the atomic guard
   // projection. An explicitly invalid revision is never treated as absent.
   if(!originals[body.otKey])throw fail(503,'La OT no está en la cobertura completa.');const inventory={};for(let i=0;i<products.length;i+=6)await Promise.all(products.slice(i,i+6).map(async p=>{inventory[p]=await track('sisventas/inventario_operativo/'+p);if(inventory[p]!=null&&Object.hasOwn(inventory[p],'_svReadRevision')&&(!Number.isSafeInteger(inventory[p]._svReadRevision)||inventory[p]._svReadRevision<0))throw fail(409,'El stock cambió.','SV_OT_DELIVERY_CONFLICT');}));
   const at=now(),name=(await scope.get("sv_chat_directorio/"+actor.uid))?.nombre||"Administración";
   for(const {index} of items){const row=resolved.materiales[index],p=catalog[row.productoKey];if(!p||String(p.codigo||p.cod||"").trim()!==String(row.cod||"").trim())throw fail(409,"El código del adicional no coincide con el producto.");}
   const plan=Model.plan({installNow:true,ot:resolved,otKey:body.otKey,items,others:originals,inventory,catalog,actor:{uid:actor.uid,role:auth.role,name},operationId:body.id,at,atomicStock:true,commandContext:{actor,lease:scope.lease}});

 const materials=structuredClone(plan.ot.materiales);
 for(const {index,qty} of items){
  const m=materials[index];
  if(m.entregada!==qty||m.instalada!==0)throw fail(409,'Cantidad no confirmada.');
  Object.assign(m,{instalada:qty,enTecnico:0,custodiaClasificada:true,estadoCustodia:'instalado'});
 }
 const complete=materials.every(m=>Lifecycle.service(m,catalog[m.productoKey])||
  (m.custodiaActiva===true&&m.custodiaClasificada===true&&m.entregada>=m.vendida&&m.stockPendiente!==true));
 const sale={...verified.sale,audit:updates[salePath+'/audit']};
 if(sale.otId&&sale.otId!==otKey&&!Model.key(sale.otId))throw fail(409,'Referencia de OT no válida.');
 const primaryOT=sale.otId&&sale.otId!==otKey?await track('sisventas/ordenes_trabajo/'+sale.otId):null;
 const final=Lifecycle.plan({before:plan.ot,changes:{materiales:materials,custodiaIniciada:true,custodiaRendida:complete},kind:'custody',sale,primary:primaryOT,others:summaries,products:catalog,actor:{uid:actor.uid,name,otKey},at:new Date(at).toISOString(),action:'Instalación confirmada de los adicionales agregados'});
 scope.beforeCommit(async({readFresh,readFreshAsUser})=>{
  const [fresh,latest,indexNow,otNow]=await Promise.all([authority(identity,readFresh),protocol(readFresh),readFresh(indexPath),readFreshAsUser(path)]);
  if(digest(fresh)!==digest(auth)||digest(latest)!==digest(activation)||digest(indexNow)!==digest(index)||digest(otNow)!==digest(current))throw fail(409,'La fuente de entrega cambió.');
  const checks=[...Array.from(tracked,([p,v])=>async()=>{if(digest(await readFresh(p))!==digest(v))throw fail(409,'Cambió el stock o la custodia.');}),...queries.map(q=>async()=>{if(digest(await store.query(q.path,q.field,q.value))!==digest(q.rows))throw fail(409,'Cambió la cobertura de OT.');})];
  for(let i=0;i<checks.length;i+=6)await Promise.all(checks.slice(i,i+6).map(fn=>fn()));
 });
 const patch={...updates,[path]:final.ot};
 delete patch[path+'/materiales'];delete patch[path+'/audit'];
 for(const product of products)patch['sisventas/inventario_operativo/'+product]=plan.inventory[product];
 for(const [k,v] of Object.entries(final.saleChanges))patch[salePath+'/'+k]=v;
 return patch;
}
module.exports={purpose,identityFor,install};
