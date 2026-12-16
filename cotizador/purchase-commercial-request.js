'use strict';
const Receipt=require('./purchase-receipt-plan');
const Deletion=require('./purchase-order-delete-model');
const Manifest=require('./purchase-scalar-manifest');
const Status=require('./purchase-order-status-plan'),Cancellation=require('./purchase-draft-delete-policy');
const Reconciliation=require('./purchase-reconciliation-plan');
const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const fail=()=>Object.assign(Error('La operación de compra necesita revisión.'),{code:'SV_PURCHASE_REQUEST_REVIEW',statusCode:409});
// Pure trusted planner. Caller still enforces authority, protected fingerprints,
// projection completeness and transactional approval admission.
async function plan({request,read,query,actor,stamp,maxTargets=512}){
 if(![512,4096].includes(maxTargets))throw fail();
 if(!request||!['receipt','order-delete','order-status','order-cancel-received','order-reconcile'].includes(request.kind)||!key(request.operationId)||!key(request.orderKey)||!key(actor)||typeof read!=='function')throw fail();
 const dependencies=[],snapshots=new Map();
 async function capture(path){if(!snapshots.has(path)){snapshots.set(path,structuredClone(await read(path)));dependencies.push(path);}return structuredClone(snapshots.get(path));}
 const path='sisventas/ordenes/'+request.orderKey,order=await capture(path);
 if(!order||order.fbKey!=null&&order.fbKey!==request.orderKey)throw fail();
 const saleKey=order.ventaFbKey,listKey=order.listaMaterialesId;
 if(saleKey&&!key(saleKey)||listKey&&!key(listKey)||order.ventaId&&!saleKey)throw fail();
 const sale=saleKey?await capture('sisventas/ventas/'+saleKey):null;
 const list=listKey?await capture('sisventas/listas_materiales/'+listKey):null;
 if(saleKey&&!sale||listKey&&!list||list?.splitBase)throw fail();
 if(!Array.isArray(order.items))throw fail();
 const inventory={};
 if(request.kind==='receipt'){
  // Validate the entire order, but only the rows being received affect physical stock.
  const ids=Array.from(order.items,item=>item?.productoKey||item?.codigo);
  if(ids.some(id=>!key(id)))throw fail();
  if(!Array.isArray(request.lines)||!request.lines.length||request.lines.length>100)throw fail();
  const selected=new Set();
  for(const line of request.lines){
   const i=line?.index;
   if(!Number.isSafeInteger(i)||i<0||i>=ids.length||!key(ids[i])||selected.has(i))throw fail();
   selected.add(i);
  }
  const products=[...new Set(ids.filter((_,i)=>selected.has(i)))];
  // Preserve order regardless of completion order. Drain in-flight reads before leaving the guard.
  for(let i=0;i<products.length;i+=4){
   const batch=products.slice(i,i+4);
   const paths=batch.map(id=>'sisventas/inventario_operativo/'+id);
   const values=await Promise.allSettled(paths.map(async p=>structuredClone(await read(p))));
   for(const [j,value] of values.entries()){
    if(value.status==='rejected')throw value.reason;
    snapshots.set(paths[j],value.value);
    dependencies.push(paths[j]);
    inventory[batch[j]]=structuredClone(value.value);
   }
  }
 }else{
  for(const item of order.items){const id=item.productoKey||item.codigo;if(!key(id))throw fail();if(!Object.hasOwn(inventory,id))inventory[id]=await capture('sisventas/inventario_operativo/'+id);}
 }
 let records;
 if(request.kind==='receipt'){
  const result=Receipt.plan({operationId:request.operationId,orderKey:request.orderKey,order,sale,inventory,lines:request.lines,stamp,actor});
  records=[{path,before:order,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))];
  if(saleKey)records.push({path:'sisventas/ventas/'+saleKey,before:sale,after:result.sale});
  if(listKey&&result.complete){
   if(typeof query!=='function')throw fail();
   const coveragePath='sv_sale_delete_relations/v1/coverage/revision',coverageRevision=await capture(coveragePath);
   if(!Number.isSafeInteger(coverageRevision)||coverageRevision<1)throw fail();
   const related=await query('sisventas/ordenes','listaMaterialesId',listKey);
   if(await read(coveragePath)!==coverageRevision)throw fail();
   if(!related||!Object.hasOwn(related,request.orderKey)||require('./sale-financial-dependencies-model').digest(related[request.orderKey])!==require('./sale-financial-dependencies-model').digest(order))throw fail();
   if(Object.entries(related).every(([id,row])=>id===request.orderKey||['recibida','cancelada'].includes(row?.estado)))records.push({path:'sisventas/listas_materiales/'+listKey,before:list,after:{...structuredClone(list),estado:'recibida',recibidaEn:stamp}});
  }
 }else if(request.kind==='order-reconcile'){
  const result=Reconciliation.plan({operationId:request.operationId,orderKey:request.orderKey,order,sale,inventory,changes:request.changes,stamp,actor});records=[{path,before:order,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))];if(sale)records.push({path:'sisventas/ventas/'+saleKey,before:sale,after:result.sale});
 }else if(request.kind==='order-status'){
  const result=Status.plan({operationId:request.operationId,orderKey:request.orderKey,order,inventory,status:request.status,stamp,actor});records=[{path,before:order,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))];
 }else{
  const args={order:{...order,fbKey:request.orderKey},inventoryByKey:inventory,sale,list},result=request.kind==='order-cancel-received'?Cancellation.cancellationPlan(args):Deletion.prepareOrderDeletion(args);
  records=Object.entries(result.patch).map(([p,after])=>({path:p,before:result.preconditions[p],after}));
 }
 const targets=records.flatMap(record=>Manifest.diff(record.path,record.before,record.after,maxTargets));Manifest.targets(targets,false,maxTargets);
 // Preserve the exact captured originals used by the plan, not a later reread.
 // The business adapter binds non-written graph dependencies to these snapshots.
 return {targets,records,dependencies,dependencySources:Object.fromEntries([...snapshots].map(([path,value])=>[path,structuredClone(value)]))};
}
module.exports=Object.freeze({plan});
