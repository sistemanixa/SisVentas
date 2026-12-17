'use strict';
const Request=require('./purchase-commercial-request'),Confirmation=require('./purchase-confirmation-plan'),Generate=require('./purchase-order-generation-plan'),Costs=require('./purchase-preparation-cost-plan'),Graph=require('./sale-delete-target-index');
const SaleDelta=require('./purchase-commercial-delta'),Materials=require('./purchase-material-decisions-plan');
const F=require('./sale-financial-dependencies-model');
const CancelInput=require('./purchase-preparation-cancel-input');
const Manual=require('./purchase-manual-order-plan'),Local=require('./purchase-local-order-generation-plan');
const ManualRows=require('./purchase-manual-row-identity');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('La preparación de compra cambió. Volvé a revisarla.'),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409});
const condition=(path,value)=>value==null?{path,present:false}:{path,present:true,value};
async function planChecked({request,read,query,actor,stamp,gatherEnabled=false,stockMode='legacy'}){
 if(!request||request.schema!==1||!key(request.operationId)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!request.input||typeof request.input!=='object')throw fail();
 const body=request.input,preconditions=[];
 if(['confirm','receipt'].includes(request.kind)&&(!['legacy','clean-v1'].includes(stockMode)||Object.hasOwn(body,'stockMode')||Object.hasOwn(request,'stockMode')))throw fail();
 if(request.kind==='gather-sources'){if(gatherEnabled!==true)throw fail();const {expectedHash,...raw}=body;const gather=require('./purchase-gather-plan').input(raw);if(expectedHash!==F.sourceDigest(null)&&gather.preparationKey===null||gather.preparationKey!==null&&expectedHash!==gather.expectedPreparationHash)throw fail();const result=await require('./purchase-gather-plan').plan({request:{...request,input:gather},read,query,actor,stamp});if(result.reused)throw Object.assign(fail(),{code:'SV_PURCHASE_GATHER_REUSED',preparationKey:result.preparationKey});return result;}
 if(typeof body.expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedHash))throw fail();
 if(require('./purchase-split-recovery-input').KINDS.includes(request.kind))return require('./purchase-split-recovery-input').plan({request,read,query,actor,stamp});
 if(request.kind==='discard-preparation')return require('./purchase-discarded-preparation-plan').plan({request,read,query});
 if(request.kind==='prepare-sale'){
  if(!key(body.saleKey)||Object.keys(body).some(k=>!['saleKey','expectedHash'].includes(k)))throw fail();const sale=await read('sisventas/ventas/'+body.saleKey);if(F.sourceDigest(sale)!==body.expectedHash)throw fail();return require('./purchase-sale-preparation-input').plan({saleKey:body.saleKey,sale,read,query,actor,stamp,operationId:request.operationId});
 }
 if(request.kind==='close-purchase'){
  if(!key(body.listKey))throw fail();const list=await read('sisventas/listas_materiales/'+body.listKey);if(F.sourceDigest(list)!==body.expectedHash)throw fail();return require('./purchase-preparation-close-plan').plan({listKey:body.listKey,list,read,query,actor,stamp});
 }
 if(request.kind==='cancel-preparation'){

  if(!key(body.listKey))throw fail();const list=await read('sisventas/listas_materiales/'+body.listKey);if(F.sourceDigest(list)!==body.expectedHash)throw fail();const result=await CancelInput.plan({listKey:body.listKey,list,read,query,operationId:request.operationId,actor,stamp});if(!result.records.length)throw fail();return result;
 }
 if(request.kind==='save-materials'){

  if(!key(body.listKey)||!Array.isArray(body.decisions))throw fail();const path='sisventas/listas_materiales/'+body.listKey,before=await read(path);if(F.sourceDigest(before)!==body.expectedHash)throw fail();const providers={};
  for(const id of new Set(body.decisions.map(row=>row.providerKey).filter(Boolean))){if(!key(id))throw fail();const p='sisventas/proveedores/'+id;providers[id]=await read(p);for(const field of ['activo','nombre'])preconditions.push(condition(p+'/'+field,providers[id]?.[field]));}
  return{purpose:'purchase-order',records:[{path,before,after:Materials.plan({list:before,decisions:body.decisions,providers,stamp,actor})}],preconditions};
 }
 if(['manual-order','edit-order'].includes(request.kind)){

  const orderKey=request.kind==='manual-order'?Manual.newKey(request.operationId):body.orderKey;if(!key(orderKey)||!key(body.providerKey)||!Array.isArray(body.items))throw fail();
  const path='sisventas/ordenes/'+orderKey,before=await read(path);if(F.sourceDigest(before)!==body.expectedHash||request.kind==='manual-order'&&before!==null)throw fail();
  if(request.kind==='manual-order'){
   if(typeof query!=='function'||typeof body.number!=='string'||!/^OC-[0-9]{4,12}$/.test(body.number))throw fail();
   const revision=await read(Graph.ROOT+'/coverage/revision');if(!Number.isSafeInteger(revision)||revision<1)throw fail();
   const sameNumber=await query('sisventas/ordenes','numero',body.number);if(sameNumber&&Object.keys(sameNumber).length)throw fail();
   if(await read(Graph.ROOT+'/coverage/revision')!==revision)throw fail();preconditions.push(condition(Graph.ROOT+'/coverage/revision',revision));
  }
  const resolvedRows=ManualRows.resolve(before,body.items);
  const retainedProvider=before?.proveedorKey===body.providerKey,provider=retainedProvider?null:await read('sisventas/proveedores/'+body.providerKey),products={},inventory={};
  if(!retainedProvider)for(const field of ['activo','nombre'])preconditions.push(condition('sisventas/proveedores/'+body.providerKey+'/'+field,provider?.[field]));
  const {pool}=require('./payment-snapshot');
  const catalogIds=[...new Set(resolvedRows.filter(r=>r.requiresCatalog).map(r=>r.input.productKey))];
  const ids=[...new Set([...body.items.map(row=>row.productKey),...(before?.items||[]).map(row=>row.productoKey||row.codigo)])];
  if(![...catalogIds,...ids].every(key))throw fail();
  const catalog=await pool(catalogIds,id=>read('sisventas/productos/'+id));
  catalogIds.forEach((id,index)=>{
    const product=catalog[index];products[id]=product;
    for(const field of ['activo','nombre','codigo','esManoDeObra','esManoObra','categoria','catId','tipoProducto','descripcion'])preconditions.push(condition('sisventas/productos/'+id+'/'+field,product?.[field]));
  });
  const stock=await pool(ids,id=>read('sisventas/inventario_operativo/'+id));
  ids.forEach((id,index)=>{inventory[id]=stock[index];});
  const result=Manual.plan({operationId:request.operationId,orderKey,order:before,orderNumber:body.number,providerKey:body.providerKey,provider,items:body.items,products,inventory,stamp,date:body.date,actor,stockMode});
  return{purpose:'purchase-order',records:[{path,before,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))],preconditions};
 }
 if(['receipt','order-delete','order-status','order-cancel-received','order-reconcile'].includes(request.kind)){
  const order=key(body.orderKey)?await read('sisventas/ordenes/'+body.orderKey):null;
  if(!key(body.orderKey)||!order||F.sourceDigest(order)!==body.expectedHash)throw fail();
  const normalized={...body,kind:request.kind,operationId:request.operationId};
  if(['receipt','order-reconcile'].includes(request.kind)){
   const field=request.kind==='receipt'?'lines':'changes';if(!Array.isArray(body[field])||!body[field].length||body[field].length>100)throw fail();normalized[field]=[];
   for(const row of body[field]){
    if(!Number.isSafeInteger(row.index)||row.index<0||!order.items?.[row.index]||!key(row.providerKey))throw fail();
    const path='sisventas/proveedores/'+row.providerKey,provider=await read(path);if(!provider||provider.activo===false||typeof provider.nombre!=='string'||!provider.nombre.trim())throw fail();
    for(const name of ['activo','nombre'])preconditions.push(condition(path+'/'+name,provider[name]));
    normalized[field].push({index:row.index,unitCost:row.unitCost,providerKey:row.providerKey,provider:provider.nombre,...(field==='lines'?{quantity:row.quantity,expectedItem:structuredClone(order.items[row.index])}:{})});
   }
  }
  const protocol=await read('sv_purchase_protocol/config');
  const result=await Request.plan({request:normalized,read,query,actor,stamp,maxTargets:protocol?.approvalSchema===2?4096:512});
  if(request.kind==='receipt'&&stockMode==='clean-v1'){
   const stocks=result.records.filter(row=>row.path.startsWith('sisventas/inventario_operativo/'));
   if(!stocks.length||stocks.some(row=>!Confirmation.cleanStock(row.before))||
      F.sourceDigest(result.dependencySources['sisventas/ordenes/'+body.orderKey])!==body.expectedHash)throw fail();
  }
  // Request captures its own order. Bind that snapshot to the operator's reviewed version.
  if((request.kind==='order-status'||request.kind==='order-delete')&&
     F.sourceDigest(result.dependencySources['sisventas/ordenes/'+body.orderKey])!==body.expectedHash)throw fail();
  const affected=new Set(result.records.map(r=>r.path));
  for(const dependency of result.dependencies)if(!affected.has(dependency)&&Graph.roots.some(root=>dependency.startsWith(root+'/'))){
   if(!Object.hasOwn(result.dependencySources,dependency))throw fail();
   const raw=result.dependencySources[dependency],path=Graph.recordPath(dependency)+'/sourceHash',hash=await read(path);
   if(raw===null||raw===undefined||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||hash!==F.sourceDigest(raw))throw fail();
   preconditions.push(condition(path,hash));
  }
  if(result.dependencies.includes(Graph.ROOT+'/coverage/revision')){
   const path=Graph.ROOT+'/coverage/revision',revision=result.dependencySources[path];
   if(!Number.isSafeInteger(revision)||revision<1||await read(path)!==revision)throw fail();
   preconditions.push(condition(path,revision));
  }
  return{purpose:request.kind==='receipt'?'purchase-receipt':request.kind==='order-status'?'purchase-order':request.kind==='order-reconcile'?'purchase-costs':'purchase-delete',records:result.records,preconditions};
 }
 if(!['confirm','apply-costs'].includes(request.kind)||!key(body.listKey))throw fail();
 const listPath='sisventas/listas_materiales/'+body.listKey,list=await read(listPath);
 if(F.sourceDigest(list)!==body.expectedHash)throw fail();
 if(!list||list.splitBase||list.compraConjuntaId||list.desagrupada||list.compraConfirmacion||list.ordenesIds?.length||list.cancelacionExteriorPendiente||list.aplicacionExteriorPendiente||list.cancelacionExteriorBloqueo||['cancelada','cerrada','recibida','ordenada'].includes(list.estado)||list.simuladorParaguay&&(list.simuladorParaguay.version!==6||!list.simuladorParaguay.complete)||!list.simuladorParaguay&&request.kind!=='confirm')throw fail();
 const sim=list.simuladorParaguay||{rows:Local.decisions(list).map(r=>({productKey:r.item.productoKey||r.item.codigo,qty:r.quantity,existing:r.existing,providerKey:r.item.proveedorKey})),extras:[]},sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:body.listKey,ventaFbKey:list.ventaFbKey,ventaId:list.ventaId}]:[],children={},sales={};
 if(!Array.isArray(sources)||sources.length>20)throw fail();
 for(const source of sources){
  if(!key(source.listId)||!key(source.ventaFbKey)||Object.hasOwn(sales,source.ventaFbKey))throw fail();
  children[source.listId]=source.listId===body.listKey?list:await read('sisventas/listas_materiales/'+source.listId);sales[source.ventaFbKey]=await read('sisventas/ventas/'+source.ventaFbKey);
  const child=children[source.listId],sale=sales[source.ventaFbKey];if(!child||child.splitBase||child.ventaFbKey!==source.ventaFbKey||source.listId!==body.listKey&&child.compraConjuntaId!==body.listKey||!sale||sale.eliminado||sale.anulada||sale.anulado)throw fail();
 }
 for(const row of [...sim.rows||[],...sim.extras||[]]){
  if(row.purchaseExcluded===true||row.method==='stock'||Number(row.qty??row.requestedQty??0)===0)continue;
  if(!key(row.providerKey))throw fail();const path='sisventas/proveedores/'+row.providerKey,provider=await read(path);
  if(!provider||provider.activo===false||typeof provider.nombre!=='string'||!provider.nombre.trim())throw fail();
  for(const field of ['activo','nombre'])preconditions.push(condition(path+'/'+field,provider[field]));
 }
 const records=[];
 if(request.kind==='apply-costs'){
  const protocol=await read('sv_purchase_protocol/config'),maxTargets=protocol?.approvalSchema===2?4096:512;
  for(const source of sources){const before=sales[source.ventaFbKey],rows=(sim.rows||[]).filter(row=>list.origen!=='conjunta'||row.sourceListId===source.listId),after=Costs.plan({sale:before,rows,rate:sim.parameters?.usd});SaleDelta.sale({saleKey:source.ventaFbKey,before,after,maxTargets});const entry={ts:stamp,usuario:actor,accion:'Compra exterior aplicada desde la preparación'};if(before.audit!=null&&(typeof before.audit!=='object'||Object.getPrototypeOf(before.audit)!==Object.prototype&&!Array.isArray(before.audit)))throw fail();after.audit=Array.isArray(before.audit)?[...structuredClone(before.audit),entry]:{...structuredClone(before.audit||{}),['purchase_'+request.operationId]:entry};records.push({path:'sisventas/ventas/'+source.ventaFbKey,before,after});}
  const next=structuredClone(list);next.aplicacionExteriorId=request.operationId;next.estado='preparacion';next.simuladorParaguay.exteriorAppliedAt=stamp;records.push({path:listPath,before:list,after:next});
  for(const source of sources)if(source.listId!==body.listKey){
   const raw=children[source.listId],hashPath=Graph.recordPath('sisventas/listas_materiales/'+source.listId)+'/sourceHash',hash=await read(hashPath);
   if(raw===null||raw===undefined||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)||hash!==F.sourceDigest(raw))throw fail();
   preconditions.push(condition(hashPath,hash));
  }
  return{purpose:'purchase-costs',records,preconditions};
 }
 const date=new Date(stamp).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}),planned=list.simuladorParaguay?Generate.plan({...list,fbKey:body.listKey},sim,{stamp,date,actor}):Local.plan({...list,fbKey:body.listKey},{stamp,date,actor}),orders={},inventory={};
 for(const order of planned){orders[order.fbKey]=await read('sisventas/ordenes/'+order.fbKey);for(const item of order.items){const product=item.productoKey||item.codigo;if(!key(product))throw fail();if(!Object.hasOwn(inventory,product))inventory[product]=await read('sisventas/inventario_operativo/'+product);}}
 for(const row of sim.rows||[])if(row.purchaseExcluded!==true&&Number(row.existing)>0){const product=row.productKey||row.code;if(!key(product))throw fail();if(!Object.hasOwn(inventory,product))inventory[product]=await read('sisventas/inventario_operativo/'+product);}
 const confirm=stockMode==='clean-v1'?Confirmation.planClean:Confirmation.plan;
 const result=confirm({operationId:request.operationId,listKey:body.listKey,list,children,sales,inventory,orders,stamp,date,actor});
 if(stockMode==='clean-v1'){
  // Los artículos cubiertos sólo por existencias no generan una escritura de stock.
  // Conservar sus condiciones y la revisión física incluso cuando no hay movimiento.
  for(const [id,before] of Object.entries(inventory)){
   if(before===null)continue;
   for(const field of ['general','enCompra','stockFlowRevision','_svReadRevision','reservado','consumido','asignaciones','rendicionesOT'])
    preconditions.push(condition('sisventas/inventario_operativo/'+id+'/'+field,before[field]));
  }
 }
 records.push({path:listPath,before:list,after:result.list});
 for(const [domain,rows,before]of [['listas_materiales',result.children,children],['ventas',result.sales,sales],['inventario_operativo',result.inventory,inventory],['ordenes',result.orders,orders]])for(const [id,after]of Object.entries(rows))records.push({path:'sisventas/'+domain+'/'+id,before:before[id],after});
 return{purpose:'purchase-order',records,preconditions};
}
async function plan(input){
 const io=fn=>typeof fn!=='function'?fn:async(...args)=>{try{return await fn(...args);}catch(cause){throw Object.assign(Error('No se pudo verificar una fuente de Compras.'),{code:'SV_PURCHASE_READ_FAILED',statusCode:503,cause});}};
 try{const result=await planChecked({...input,read:io(input.read),query:io(input.query)}),conditions=new Map();
  for(const condition of result.preconditions||[]){const previous=conditions.get(condition.path);if(previous&&F.digest(previous)!==F.digest(condition))throw fail();conditions.set(condition.path,condition);}
  return{...result,preconditions:[...conditions.values()]};
 }catch(error){
 // Canonical pure commercial models use ordinary Error for reviewable data.
 // Transport/import failures and programming exceptions remain retryable faults.
 if(error?.code==='SV_PURCHASE_DELETE_BLOCKED'&&!error.statusCode)throw Object.assign(error,{statusCode:409});
 if(error?.name==='Error'&&!error.code)throw Object.assign(Error(error.message),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409});
 throw error;
}}
module.exports=Object.freeze({plan});
