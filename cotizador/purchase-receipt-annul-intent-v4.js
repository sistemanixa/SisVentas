'use strict';
const Identity=require('./purchase-receipt-identity-v4');
const Authority=require('./purchase-receipt-authority-v4');
const Model=require('../js/core/purchase-receipt-annul-model.v1');
const F=require('./sale-financial-dependencies-model');
const {isDeepStrictEqual:same}=require('node:util');
const fail=()=>Object.assign(Error('Revisá el comprobante y la declaración de anulación.'),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409});
const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const fields=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function declarationOf(value){
 if(!fields(value,['kind','reason','receiptIds','quantities','custody','priorEffect'])||!['incorrect-entry','supplier-return'].includes(value.kind)||typeof value.reason!=='string'||value.reason.trim().length<5||value.reason.length>1000||value.custody!=='none-affected'||value.priorEffect!=='not-reversed'||!Array.isArray(value.receiptIds)||!value.receiptIds.length||value.receiptIds.length>100||!value.receiptIds.every(key)||new Set(value.receiptIds).size!==value.receiptIds.length||!Array.isArray(value.quantities)||!value.quantities.length||value.quantities.length>100)throw fail();
 const used=new Set();for(const row of value.quantities){if(!fields(row,['index','quantity'])||!Number.isInteger(row.index)||row.index<0||used.has(row.index)||typeof row.quantity!=='number'||!Number.isFinite(row.quantity)||row.quantity<=0)throw fail();used.add(row.index);}
 return structuredClone(value);
}
// A sale's explicit order list and the reverse index must agree. Never
// reconstruct a missing order by scanning the collection or by SKU alone.
async function reverseCost({read,orderKey,order,operationId,actor,stamp}){
 const Graph=require('./sale-delete-target-index');
 const saleKey=order.ventaFbKey;
 if(!key(saleKey))throw fail();
 const path='sisventas/ventas/'+saleKey,sale=await read(path),ids=sale?.ordenesCompraIds;
 if(!Array.isArray(ids)||!ids.includes(orderKey)||ids.length>64||!ids.every(key)||new Set(ids).size!==ids.length)throw fail();
 const coverage=await read(Graph.ROOT+'/coverage');
 Graph.validateConfig(await read(Graph.CONFIG),coverage);
 Graph.validateRecord(path,sale,await read(Graph.recordPath(path)));
 const orders={},origins={},indexed=new Set();
 for(const bucket of Graph.bucketPathsForSale({...sale,fbKey:saleKey})){
  if(!['technical','businessExact','businessDigits'].includes(bucket.split('/').at(-2)))continue;
  const members=await read(bucket);
  if(members===null)continue;
  if(!Graph.plain(members)||Object.keys(members).length>64)throw fail();
  for(const [hash,flag] of Object.entries(members)){
   if(!/^[a-f0-9]{64}$/.test(hash)||flag!==true)throw fail();
   const ref=Graph.ROOT+'/records/'+hash;
   const entry=Graph.validateImage(await read(ref));
   if(Graph.recordPath(entry.path)!==ref||!entry.tokens?.includes(bucket.slice((Graph.ROOT+'/refs/').length)))throw fail();
   if(entry.domain==='ordenes')indexed.add(entry.key);
  }
 }
 if(indexed.size!==ids.length||ids.some(id=>!indexed.has(id)))throw fail();
 for(const id of ids){
  const p='sisventas/ordenes/'+id,row=await read(p);
  if(row?.ventaFbKey!==saleKey||(row.ventaId!=null&&row.ventaId!==sale.id))throw fail();
  Graph.validateRecord(p,row,await read(Graph.recordPath(p)));
  orders[id]=row;
 }
 if(!Graph.plain(sale.recepcionesAplicadas))throw fail();
 for(const id of Object.keys(sale.recepcionesAplicadas)){
  if(!key(id))throw fail();
  const origin=await read(Identity.path(id));
  if(!origin||!Object.hasOwn(orders,origin.orderKey)||Object.hasOwn(origin,'reversedBy'))throw fail();
  Identity.verify({orderKey:origin.orderKey,order:orders[origin.orderKey],operationId:id,record:origin});
  origins[id]=origin;
 }
 const result=require('./purchase-receipt-cost-reversal-v4').plan({
  kind:'incorrect-entry',orderKey,saleKey,sale:structuredClone(sale),orders,origins,actor,stamp
 });
 const revision=sale._svReadRevision??0;
 if(!result?.sale||!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(revision+1))throw fail();
 const after={...result.sale,_svReadRevision:revision+1,_svReadOperation:operationId};
 return {path,before:sale,after};
}
function create({readFresh,authenticatedActor,now=Date.now}={}){
 const auth=Authority.create({readFresh,authenticatedActor,kind:'order-cancel-received'});
 async function prepare({orderKey,operationId,expectedHash,declaration}={}){
  if(!key(orderKey)||!key(operationId)||!/^[a-f0-9]{64}$/.test(expectedHash||''))throw fail();
  const declared=declarationOf(declaration),actor=await authenticatedActor();
  const access=await auth.authorize({uid:actor?.uid,orderKey,operationId});
  const preconditions=structuredClone(access.preconditions),orderPath='sisventas/ordenes/'+orderKey;
  async function read(path){if(Object.hasOwn(preconditions,path))return structuredClone(preconditions[path]);if(Object.keys(preconditions).length>=64)throw fail();const value=await readFresh(path);if(value===undefined)throw fail();preconditions[path]=structuredClone(value);return structuredClone(value);}
  const order=await read(orderPath);if(!order)throw fail();
  const marker=await read('sisventas/config/stockFlow');if(marker?.schema!==1||marker.ready!==true||!key(marker.cutId))throw fail();
  const saved=order.anulacionRecepcion;
  if(!Array.isArray(order.recepciones)||!same(declared.receiptIds,order.recepciones.map(r=>r?.id))||declared.receiptIds.includes(operationId))throw fail();
  const originUpdates={};
  for(const id of declared.receiptIds){
   const slot=Identity.path(id),origin=await read(slot);
   if(!origin)throw fail();
   const {reversedBy,...record}=origin;
   if(saved?reversedBy!==operationId:Object.hasOwn(origin,'reversedBy'))throw fail();
   try{Identity.verify({orderKey,order,operationId:id,record});}catch{throw fail();}
   if(!saved)originUpdates[slot]={...record,reversedBy:operationId};
  }
  if(saved){
   const products=new Set((order.items||[]).filter(row=>(row.cantidadOrdenada??row.cantidad)>0).map(row=>row.productoKey));
   if(saved.schema!==1||saved.sourceKey!==operationId||saved.kind!==declared.kind||!same(saved.receiptIds,declared.receiptIds)||
      saved.cutId!==marker.cutId||saved.evidenceOrigin!=='authorized-responsible-declaration'||
      !Number.isSafeInteger(saved.stamp)||saved.stamp<=0||!Array.isArray(saved.products)||
      saved.products.length!==products.size||new Set(saved.products).size!==products.size||
      saved.products.some(p=>!products.has(p)))throw fail();
   if(saved.operationId!==operationId||saved.actor!==access.uid||!same(saved.declaration,declared)||!saved.beforeHash||saved.beforeHash!==expectedHash||!order.anulada||order.estado!=='cancelada'||!Array.isArray(saved.products)||!saved.products.length||!saved.products.every(key))throw fail();
   for(const p of saved.products){const stock=await read('sisventas/inventario_operativo/'+p);if(stock?.operaciones?.[operationId]!==saved.stamp)throw fail();}
   await recheck();return{status:'replay',operationId,orderKey,records:[],preconditions};
  }
  if(F.sourceDigest(order)!==expectedHash||!Array.isArray(order.items))throw fail();
  const received=order.items.map((row,index)=>({index,quantity:row.cantidadRecibida??0})).filter(r=>r.quantity>0);
  if(!same(received,declared.quantities))throw fail();
  const inventory={};for(const row of order.items){if(!key(row.productoKey))throw fail();if(!Object.hasOwn(inventory,row.productoKey))inventory[row.productoKey]=await read('sisventas/inventario_operativo/'+row.productoKey);}
  const stamp=now();
  let calculation;
  try{
   calculation=Model.calculate({operationId,actor:access.uid,stamp,orderKey,order,expectedRevision:order._svReadRevision??0,inventory,
   evidence:{kind:declared.kind,sourceKey:operationId,orderKey,operationId,receipts:structuredClone(order.recepciones)},
   custody:{orderKey,lines:order.items.map((r,index)=>({index,productKey:r.productoKey,delivered:0,installed:0,returnPending:0,damaged:0,missing:0}))}}).calculation;
  }catch(cause){
   if(cause?.code!=='SV_PURCHASE_ANNUL_REVIEW')throw cause;
   throw Object.assign(fail(),{cause});
  }
  // Zero custody is the responsible user's explicit assertion, NOT a scan or
  // inferred historical fact. Preserve its provenance as declaration in order.
  const products=Object.keys(calculation.inventory);
  calculation.order.anulacionRecepcion={...calculation.order.anulacionRecepcion,declaration:declared,beforeHash:expectedHash,products,cutId:marker.cutId,evidenceOrigin:'authorized-responsible-declaration'};
  const records=[{path:orderPath,before:order,after:calculation.order},...products.map(p=>({path:'sisventas/inventario_operativo/'+p,before:inventory[p],after:calculation.inventory[p]}))];
  if(declared.kind==='incorrect-entry'&&(order.ventaFbKey!=null||order.ventaId!=null||order.origen==='venta')){
   try{records.push(await reverseCost({read,orderKey,order,operationId,actor:access.uid,stamp}));}
   catch(cause){throw Object.assign(fail(),{cause});}
  }
  await recheck();return{status:'prepared',operationId,orderKey,records,preconditions,originUpdates,requires:['canonical-projections','conditional-commit']};
  async function recheck(){const current=await auth.authorize({uid:access.uid,orderKey,operationId});if(!same(current.preconditions,access.preconditions))throw fail();}
 }
 return Object.freeze({prepare});
}
module.exports=Object.freeze({create});
