'use strict';
// Internal only. Use after Joint has reconstructed and compared the plan.
// The host owns the database-wide receipt slot and its conditional commit.
const {digest}=require('./labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
function check(ok){
 if(!ok)throw Object.assign(Error('Revisá el comprobante original de la orden.'),{code:'SV_OC_RECEIPT_IDENTITY_REVIEW'});
}
function identity(orderKey,order,operationId){
 check(key(orderKey)&&key(operationId)&&Array.isArray(order?.recepciones)&&Array.isArray(order.items));
 const ids=new Set();
 for(const r of order.recepciones){check(key(r?.id)&&!ids.has(r.id));ids.add(r.id);}
 const event=order.recepciones.find(r=>r.id===operationId);
 check(key(event?.usuario)&&Number.isSafeInteger(event.ts)&&event.ts>0&&Array.isArray(event.items)&&event.items.length>0&&event.items.length<=100);
 const products=[],used=new Set();
 for(const line of event.items){
  const i=line?.index,sku=order.items[i]?.productoKey;
  check(Number.isSafeInteger(i)&&i>=0&&!used.has(i)&&key(sku)&&Number.isFinite(line.cantidad)&&line.cantidad>0&&Number.isFinite(line.costoUnitarioReal)&&line.costoUnitarioReal>=0);
  used.add(i);products.push([i,sku]);
 }
 const eventHash=digest(event);
 return Object.freeze({schema:1,operationId,orderKey,actorUid:event.usuario,stamp:event.ts,eventHash,
  bindingHash:digest(['joint-receipt-v1',orderKey,operationId,event.usuario,eventHash,products])});
}
function prepare({plan,orderKey,actorUid,stamp,previous}){
 // A missing read is not an absent slot. A replay is never a new commit.
 check(previous===null&&key(actorUid)&&key(orderKey)&&key(plan?.operationId));
 const path='sisventas/ordenes/'+orderKey,order=plan.patch[path],prior=plan.preconditions[path];
 check(Object.keys(plan.patch).filter(p=>/^sisventas\/ordenes\/[^/]+$/.test(p)).length===1);
 const record=identity(orderKey,order,plan.operationId);
 check(record.actorUid===actorUid&&record.stamp===stamp&&Array.isArray(prior?.items));
 check(same(prior.recepciones??[],order.recepciones.slice(0,-1))&&order.recepciones.at(-1).id===plan.operationId);
 for(const {index} of order.recepciones.at(-1).items){
  const sku=order.items[index].productoKey,p='sisventas/inventario_operativo/'+sku;
  check(prior.items[index]?.productoKey===sku&&plan.preconditions[p]&&!Object.hasOwn(plan.preconditions[p].operaciones||{},record.operationId));
  check(plan.patch[p]?.operaciones?.[record.operationId]===stamp);
 }
 return Object.freeze({operationId:record.operationId,expected:null,value:record});
}
function verify({orderKey,order,operationId,record}){
 check(same(identity(orderKey,order,operationId),record));
 return true;
}
function path(id){
 check(key(id)&&id.length<=128);
 return 'sv_purchase_receipt_origins/v1/'+id;
}
module.exports=Object.freeze({prepare,verify,path});
