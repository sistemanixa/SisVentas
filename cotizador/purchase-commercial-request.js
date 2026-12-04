'use strict';
const Receipt=require('./purchase-receipt-plan');
const Deletion=require('./purchase-order-delete-model');
const Manifest=require('./purchase-scalar-manifest');
const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const fail=()=>Object.assign(Error('La operación de compra necesita revisión.'),{code:'SV_PURCHASE_REQUEST_REVIEW',statusCode:409});
// Pure trusted planner. Caller still enforces authority, protected fingerprints,
// projection completeness and transactional approval admission.
async function plan({request,read,actor,stamp}){
 if(!request||!['receipt','order-delete'].includes(request.kind)||!key(request.operationId)||!key(request.orderKey)||!key(actor)||typeof read!=='function')throw fail();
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
 for(const item of order.items){const id=item.productoKey||item.codigo;if(!key(id))throw fail();if(!Object.hasOwn(inventory,id))inventory[id]=await capture('sisventas/inventario_operativo/'+id);}
 let records;
 if(request.kind==='receipt'){
  const result=Receipt.plan({operationId:request.operationId,orderKey:request.orderKey,order,sale,inventory,lines:request.lines,stamp,actor});
  records=[{path,before:order,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))];
  if(saleKey)records.push({path:'sisventas/ventas/'+saleKey,before:sale,after:result.sale});
 }else{
  const result=Deletion.prepareOrderDeletion({order:{...order,fbKey:request.orderKey},inventoryByKey:inventory,sale,list});
  records=Object.entries(result.patch).map(([p,after])=>({path:p,before:result.preconditions[p],after}));
 }
 const targets=records.flatMap(record=>Manifest.diff(record.path,record.before,record.after));Manifest.targets(targets);
 return {targets,records,dependencies};
}
module.exports=Object.freeze({plan});
