'use strict';
const {summaryDigest}=require('./ot-summary-digest');
const {digest}=require('./labor-guard'),Policy=require('./ot-lifecycle-policy'),Index=require('./record-list-model'),Model=require('./ot-delivery-model'),{normalizeRtdb}=require('./payment-membership-index');
const fail=(statusCode,message,code='SV_OT_DELIVERY_NOT_READY')=>Object.assign(Error(message),{statusCode,code});

const sum=(...values)=>require('./commercial-models/commercial-money').quantitySum(values);
function physicalHash(record){
 const {_svReadRevision,_svReadOperation,...data}=record||{};
 return digest(normalizeRtdb(data));
}
function undoProof(transfer,adjustment,assignment,next,row,receipt){
 return {transfer,adjustment,assignment,after:physicalHash(next),row:digest(normalizeRtdb(row)),receipt:digest(normalizeRtdb(receipt))};
}
function seal(plan,before,inventory){
 const r=plan.receipt;
 if(r.items.length!==1||Object.keys(before.remitosEntrega||{}).length||before.custodiaIniciada||before.custodiaRendida||Object.values(before.materiales||{}).some(row=>row?.entregada||row?.instalada||row?.devuelta||row?.custodiaActiva))return;
 const item=r.items[0],p=item.productoKey,v=item.ventaFbKey,m=before.materiales[item.index],old=inventory[p],next=plan.inventory[p];
 const entry=next.confirmacionesOT?.[r.id]?.['r'+item.index];
 if(!entry||entry.stockDiscrepancy||m.stockRegistro||m.stockRevision||m.entregada||m.instalada||m.devuelta||m.custodiaActiva)return;
 const transfer=sum(old?.general||0,-next.general);
 const proof=undoProof(transfer,entry.regularization,!!old?.asignaciones?.[v],next,plan.ot.materiales[item.index],r);
 entry.undoHash=digest(proof);
 plan.ot.deshacerEntrega=proof;
}
function verifyUndoStock(ot,inventory,id,otKey){
 const reject=()=>{throw fail(409,'La entrega o el stock cambiaron. Revisá el remito.','SV_OT_DELIVERY_CONFLICT');};
 const proof=ot.deshacerEntrega,r=ot.remitosEntrega?.[id],item=r?.items?.[0],m=ot.materiales?.[item?.index];
 if(!proof||!m||r.id!==id||r.items.length!==1||Object.keys(ot.remitosEntrega).length!==1||ot.eliminado||ot.custodiaRendida||!['pendiente','en_curso','en_proceso','asignada'].includes(ot.estado)||r.tecnico!==ot.tecnico||m.instalada||m.devuelta||m.entregada!==item.cantidad||m.stockRevision!==1||Model.allocation(ot,m)!==item.ventaFbKey||proof.row!==digest(normalizeRtdb(m))||proof.receipt!==digest(normalizeRtdb(r)))reject();
 const p=item.productoKey,v=item.ventaFbKey,inv=structuredClone(inventory[p]),entry=inv?.confirmacionesOT?.[id]?.['r'+item.index];
 if(!entry||entry.undoHash!==digest(proof))reject();
 delete entry.undoHash;
 if(!entry||entry.ot!==otKey||entry.receipt!==m.stockRegistro||entry.regularization!==proof.adjustment||proof.after!==physicalHash(inv)||inv._svReadOperation!==id||ot._svListOperation!==id)reject();
 const delta=sum(proof.transfer,proof.adjustment),a=inv.asignaciones[v];
 if(proof.transfer<0||delta>item.cantidad||a.reservado<delta||inv.reservado<delta)reject();
 return {proof,r,item,m,p,v,inv,delta,a};
}
function reverse(ot,inventory,id,actor,at){
 const {proof,r,item,m,p,v,inv,delta,a}=verifyUndoStock(ot,inventory,id,actor.input.otKey);
 inv.general=sum(inv.general,proof.transfer);
 inv.reservado=sum(inv.reservado,-delta);
 a.reservado=sum(a.reservado,-delta);
 if(!proof.assignment&&!a.reservado&&!a.consumido)delete inv.asignaciones[v];
 delete inv.rendicionesOT[m.stockRegistro];
 delete inv.confirmacionesOT[id];
 if(inv.regularizacionesOT)delete inv.regularizacionesOT[id];
 for(const k of ['asignaciones','rendicionesOT','confirmacionesOT','regularizacionesOT'])if(inv[k]&&!Object.keys(inv[k]).length)delete inv[k];
 const next=structuredClone(ot),row=next.materiales[item.index];
 for(const k of ['entregadoEn','entregadoPor','entregadoA','stockRegistro','stockRevision','stockPendiente'])delete row[k];
 Object.assign(row,{entregada:0,custodiaActiva:false,custodiaClasificada:false});
 delete next.remitosEntrega;delete next.deshacerEntrega;delete next.custodiaTecnico;
 next.custodiaIniciada=false;next.custodiaRendida=false;
 next.audit=[...Object.values(next.audit||{}),{tipo:'entrega_deshecha',operationId:actor.opId,actorUid:actor.uid,fecha:at,accion:'Entrega anulada · '+r.numero,remito:r,ajusteAnulado:proof.adjustment,reintegro:proof.transfer}];
 return {ot:next,inventory:{[p]:inv}};
}
function createOTDelivery({requireDeliveryStockProof=false,store,guard,enabled=false,commercialPages=false,now=Date.now}){
 if(typeof requireDeliveryStockProof!=='boolean')throw TypeError('Política de entrega inválida.');
 // Settle every read before leaving a lease, including on rejection.
 async function together(tasks){
  const rows=await Promise.allSettled(tasks.map(task=>Promise.resolve().then(task)));
  for(const row of rows)if(row.status==='rejected')throw row.reason;
  return rows.map(row=>row.value);
 }
 async function protocol(read){
  const paths=['sv_labor_config','sv_operational_read_config','sv_record_list_config'];
  if(commercialPages)paths.push('sv_commercial_pages_config','sv_commercial_pages/v1/coverage');
  const [proof,labor,operational,records,config,coverage]=await together([
   ()=>store.verifyOTDeliveryFence?.(),...paths.map(path=>()=>read(path))
  ]);
  if(requireDeliveryStockProof&&labor?.otDeliveryStockVersion!==1)throw fail(503,'La entrega requiere la versión de stock verificada.');
  // Delivery uses the deployed operational writer and its certified OT index.
  // It does not require enabling unrelated financial/history writers.
  if(!enabled||labor?.otLifecycleVersion!==1||[labor,operational,records].some(c=>c?.schema!==1||c.ready!==true)||typeof operational.generation!=='string'||!operational.generation||proof?.verified!==true||proof.schema!==1||proof.canonicalOT!==true||proof.inventory!==true||!/^[a-f0-9]{64}$/.test(proof.rulesDigest||''))throw fail(503,'La entrega requiere el protocolo conjunto de OT y stock verificado.');
  let pages=null;
  if(commercialPages){if(config?.schema!==1||config.ready!==true||typeof config.generation!=='string'||!config.generation||coverage?.schema!==1||coverage.ready!==true||coverage.generation!==config.generation||!Number.isSafeInteger(coverage.revision)||coverage.revision<0)throw fail(503,'El listado comercial todavía no está preparado.');pages={config,coverage};}
  return{labor,operational,records,proof,pages};
 }
 async function authority(identity,read){if(!identity?.uid||identity.claims?.uid!==identity.uid||identity.viewing)throw fail(403,'Sesión requerida.');
  const [profile,reset]=await together([()=>read('sv_chat_roles/'+identity.uid),()=>read('sv_access_resets/'+identity.uid)]);
  const cfg=await read('sv_permisos/'+profile?.rol);const context=Policy.authority(profile,cfg,'delivery');if(identity.claims.svPasswordChangeRequired||reset?.required||reset?.version!=null&&reset.version!==identity.claims.svAccessVersion)throw fail(403,'Actualizá tu acceso.');return{...context,profile};}
 function resolver(query,resolvedCodes=new Map(),productsByKey){
  return async function productKey(row){
   if(Model.key(row?.productoKey))return row.productoKey;
   const code=row?.cod||row?.codigo;
   if(typeof code!=='string'||!code.trim())throw fail(409,'El código del material requiere revisión.');
   if(resolvedCodes.has(code))return resolvedCodes.get(code);
   const match=(async()=>{
    const results=await together(['codigo','cod'].map(field=>()=>query('sisventas/productos',field,code)));
    const keys=[...new Set(results.flatMap(rows=>Object.keys(rows||{})))];
    if(keys.length!==1||!Model.key(keys[0]))throw fail(409,'El código de producto falta o es ambiguo.','SV_OT_DELIVERY_PRODUCT');
    const key=keys[0];
    if(productsByKey){
     for(const rows of results)if(rows&&Object.hasOwn(rows,key)){
      if(productsByKey.has(key)&&digest(productsByKey.get(key))!==digest(rows[key]))throw fail(409,'El producto cambió.','SV_OT_DELIVERY_CONFLICT');
      productsByKey.set(key,rows[key]);
     }
    }
    return key;
   })();
   resolvedCodes.set(code,match);
   return match;
  };
 }
 function changed(index,stock){
  const balance=stock===null?0:stock?.general;
  throw Object.assign(fail(409,'Cambió el stock del renglón '+(index+1)+'. Disponible general: '+(Number.isFinite(balance)?balance:'por verificar')+'. Revisá y volvé a confirmar.','SV_OT_DELIVERY_CONFLICT'),{svLaborAttempted:false});
 }
 function stamp(identity,otKey,otHash,key,stock){
  if(stock===undefined)throw fail(409,'No se pudo verificar el inventario.');
  return digest([identity.uid,otKey,otHash,key,stock]);
 }
 async function snapshot(identity,otKey,ot,hash,stockIndex){
  const rows=ot.materiales??[];
  if(!Array.isArray(rows)||rows.length>500)throw fail(409,'Revisá los materiales de la OT.');
  const hashes={},pending=new Map(),resolve=resolver((...args)=>store.query(...args));
  if(stockIndex!=null){
   if(typeof stockIndex!=='string'||!/^(0|[1-9][0-9]{0,2})$/.test(stockIndex)||
     !Object.hasOwn(rows,stockIndex)||!rows[stockIndex])throw fail(409,'Volvé a abrir la línea de entrega.','SV_OT_DELIVERY_CONFLICT');
   const key=await resolve(rows[stockIndex]);
   hashes[stockIndex]=stamp(identity,otKey,hash,key,await store.read('sisventas/inventario_operativo/'+key));
   return hashes;
  }
  // Two alias queries at most per material without a canonical key.
  const width=rows.some(row=>row&&!Model.key(row.productoKey))?3:6;
  for(let i=0;i<rows.length;i+=width)await together(rows.slice(i,i+width).map((row,j)=>async()=>{
   if(!row)return;
   const key=await resolve(row);
   if(!pending.has(key))pending.set(key,store.read('sisventas/inventario_operativo/'+key));
   hashes[i+j]=stamp(identity,otKey,hash,key,await pending.get(key));
  }));
  return hashes;
 }
 async function available(identity,{otKey,stockIndex}={}){await protocol(p=>store.read(p));await authority(identity,p=>store.read(p));if(!Model.key(otKey))throw fail(409,'La OT no existe.');const ot=await store.readAsUser('sisventas/ordenes_trabajo/'+otKey,identity);if(!ot)throw fail(409,'La OT no existe.');const expectedOTHash=digest(ot);return{ok:true,ready:true,version:1,atomicStock:true,otKey,otRevision:ot._svListRevision??0,expectedOTHash,stockProof:await snapshot(identity,otKey,ot,expectedOTHash,stockIndex)};}
 async function executeInternal(identity,body,started){
  if(!body||Object.keys(body).some(k=>!['id','kind','otKey','expectedOTHash','stockProof','changes','action'].includes(k))||body.kind!=='delivery'||!Model.key(body.id)||body.id.length<8||!Model.key(body.otKey)||!/^[a-f0-9]{64}$/.test(body.expectedOTHash)||!body.changes||Object.keys(body.changes).length!==1||!(Array.isArray(body.changes.entregas)||Model.key(body.changes.undoDelivery))||typeof body.action!=='string'||body.action.length>240)throw fail(400,'Solicitud de entrega inválida.','SV_OT_DELIVERY_INPUT');
  const read=p=>store.read(p);await protocol(read);const auth=await authority(identity,read),path='sisventas/ordenes_trabajo/'+body.otKey,initial=await store.readAsUser(path,identity);if(!initial||!Model.key(initial.ventaFbKey))throw fail(409,'La OT requiere una venta canónica.');
  const undo=body.changes.undoDelivery;if(undo&&(auth.role!=='admin'||undo===body.id))throw fail(403,'Sólo un administrador puede deshacer la entrega.');
  const actor={uid:identity.uid,claims:identity.claims,mode:'user',...auth,opId:body.id,transportDigest:digest(body),operation:'ot-lifecycle',input:body,otClosed:Index.closed?.(initial)||false};actor.otLifecycle=Policy.issue({uid:actor.uid,otKey:body.otKey,saleKey:initial.ventaFbKey,operationId:body.id,kind:'delivery',...auth});
  started();const result=await guard.run(actor,async scope=>{
   const activation=await protocol(p=>scope.get(p)),current=await scope.getAsUser(path);if(current?.ventaFbKey!==initial.ventaFbKey||digest(current)!==body.expectedOTHash)throw fail(409,'La OT cambió.','SV_OT_DELIVERY_CONFLICT');
   const tracked=new Map(),pendingReads=new Map(),queries=[],pendingQueries=new Map(),resolvedCodes=new Map();
   async function track(p){if(!pendingReads.has(p))pendingReads.set(p,(async()=>{const v=await scope.get(p);tracked.set(p,v);return v;})());return pendingReads.get(p);}
   async function query(path,field,value){const id=JSON.stringify([path,field,value]);if(!pendingQueries.has(id))pendingQueries.set(id,(async()=>{const rows=await scope.query(path,field,value);queries.push({path,field,value,rows});return rows;})());return pendingQueries.get(id);}
   const queriedProducts=new Map(),productKey=resolver(query,resolvedCodes,queriedProducts);
   const origin=require('./ot-stock-origin-v4');
   origin.legacy(current);
   if(origin.evidence(current)||current.ventaKey&&current.ventaKey!==current.ventaFbKey)origin.verify(current,await track('sisventas/ventas/'+current.ventaFbKey));
   const rowsRequested=undo?current.remitosEntrega?.[undo]?.items?.map(({index,cantidad})=>({index,cantidad})):body.changes.entregas;
   if(!rowsRequested?.length||rowsRequested.length>100)throw fail(400,'Selección de entrega inválida.','SV_OT_DELIVERY_INPUT');
   const seen=new Set(),items=rowsRequested.map(e=>{if(!e||Object.keys(e).some(k=>!['index','cantidad','series'].includes(k))||!Number.isInteger(e.index)||e.index<0||seen.has(e.index)||typeof e.cantidad!=='number'||!Number.isFinite(e.cantidad)||e.cantidad<=0)throw fail(400,'Entrega inválida.','SV_OT_DELIVERY_INPUT');seen.add(e.index);return{index:e.index,qty:e.cantidad,...(e.series!==undefined?{series:e.series}:{})};}),resolved=structuredClone(current);
   for(const item of items){if(!Number.isInteger(item.index)||item.index<0||!resolved.materiales?.[item.index])throw fail(400,'Ítem de entrega inválido.','SV_OT_DELIVERY_INPUT');resolved.materiales[item.index].productoKey=await productKey(resolved.materiales[item.index]);}
   const selected=items.map(item=>{const row=resolved.materiales[item.index],allocation=Model.allocation(resolved,row);if(!allocation)throw fail(409,'El destino de entrega requiere revisión.');return{product:row.productoKey,allocation};}),products=[...new Set(selected.map(s=>s.product))],destinations=[...new Set(selected.map(s=>s.allocation))],codes=new Set(),catalog={};
   for(let i=0;i<products.length;i+=6)await Promise.all(products.slice(i,i+6).map(async id=>{
    // Full product from the same guarded query. Keep BOTH final checks.
    const path='sisventas/productos/'+id;
    const product=queriedProducts.has(id)?queriedProducts.get(id):await track(path);
    if(queriedProducts.has(id))tracked.set(path,product);
    if(!product)throw fail(409,'El producto ya no existe.','SV_OT_DELIVERY_PRODUCT');catalog[id]=product;}));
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
    if(Object.keys(originals).length>=500)throw fail(503,'Demasiadas custodias para validar de forma acotada.');const original=primary.has(id)?primary.get(id):await track('sisventas/ordenes_trabajo/'+id);if(!original||summaryDigest(Index.summary('ordenes_trabajo',original))!==summaryDigest(summary))throw fail(503,'El resumen de una custodia requiere revisión.');originals[id]=structuredClone(original);for(const row of originals[id].materiales||[])if(matchesProduct(row)&&!Model.key(row.productoKey))row.productoKey=await productKey(row);
   }
   // Legacy inventory without a revision starts at zero in the atomic guard
   // projection. An explicitly invalid revision is never treated as absent.
   if(!originals[body.otKey])throw fail(503,'La OT no está en la cobertura completa.');const inventory={};for(let i=0;i<products.length;i+=6)await Promise.all(products.slice(i,i+6).map(async p=>{inventory[p]=await track('sisventas/inventario_operativo/'+p);origin.legacy(inventory[p]);if(inventory[p]!=null&&Object.hasOwn(inventory[p],'_svReadRevision')&&(!Number.isSafeInteger(inventory[p]._svReadRevision)||inventory[p]._svReadRevision<0))throw fail(409,'El stock cambió.','SV_OT_DELIVERY_CONFLICT');}));
   if(!undo&&(activation.labor.otDeliveryStockVersion===1||Object.hasOwn(body,'stockProof'))){
    const proof=body.stockProof;
    if(!proof||typeof proof!=='object'||Array.isArray(proof)||Object.keys(proof).length!==items.length)throw Object.assign(fail(409,'Volvé a preparar la entrega con el stock actualizado.','SV_OT_DELIVERY_CONFLICT'),{svLaborAttempted:false});
    for(const {index} of items){
     const key=resolved.materiales[index].productoKey,stock=inventory[key];
     if(proof[index]!==stamp(identity,body.otKey,body.expectedOTHash,key,stock)){
      changed(index,stock);
     }
    }
   }
   const plan=undo?reverse(current,inventory,undo,actor,now()):Model.plan({ot:resolved,otKey:body.otKey,items,others:originals,inventory,catalog,actor:{uid:actor.uid,role:auth.role,name:(await scope.get('sv_chat_directorio/'+actor.uid))?.nombre||'Administración'},operationId:body.id,at:now(),atomicStock:true,commandContext:{actor,lease:scope.lease}});
   if(!undo){delete plan.ot.deshacerEntrega;seal(plan,current,inventory);}
   scope.beforeCommit(async({readFresh,readFreshAsUser})=>{const fresh=await authority(identity,readFresh);if(digest(fresh)!==digest(auth))throw fail(403,'Los permisos cambiaron.');const latest=await protocol(readFresh);
    if(digest(latest)!==digest(activation))throw fail(409,'La fuente de entrega cambió.','SV_OT_DELIVERY_CONFLICT');
    const [liveIndex,liveOrder]=await together([()=>readFresh(indexPath),()=>readFreshAsUser(path)]);
    if(digest(liveIndex)!==digest(index)||digest(liveOrder)!==digest(current))throw fail(409,'La fuente de entrega cambió.','SV_OT_DELIVERY_CONFLICT');const checks=[...Array.from(tracked,([p,v])=>async()=>{
    const live=await readFresh(p);
    if(digest(live)===digest(v))return;
    const i=selected.findIndex(row=>p==='sisventas/inventario_operativo/'+row.product);
    if(i>=0&&body.changes.entregas)changed(items[i].index,live);
    throw fail(409,'La custodia o el stock cambió.','SV_OT_DELIVERY_CONFLICT');
   }),...queries.map(q=>async()=>{if(digest(await store.query(q.path,q.field,q.value))!==digest(q.rows))throw fail(409,'Cambió el conjunto de OT o productos.','SV_OT_DELIVERY_CONFLICT');})];for(let i=0;i<checks.length;i+=6)await together(checks.slice(i,i+6));});
   const patch={[path]:plan.ot};for(const product of products)patch['sisventas/inventario_operativo/'+product]=plan.inventory[product];
   await scope.update(patch);return{ok:true,committed:true,operationId:body.id,receiptId:body.id,otKey:body.otKey};
  });
  await authority(identity,read);return result;
 }
 async function execute(identity,body){let started=false;try{return await executeInternal(identity,body,()=>{started=true;});}catch(error){if(!started)error.svLaborAttempted=false;throw error;}}
 return{execute,available};
}
module.exports={createOTDelivery,verifyUndoStock,undoProof};
