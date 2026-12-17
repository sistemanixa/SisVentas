'use strict';
// Request scoped. Not registered as an endpoint.
const Identity=require('./purchase-receipt-identity-v4');
const Authority=require('./purchase-receipt-authority-v4');
const exact=(o,keys)=>o&&Object.keys(o).sort().join('|')===keys&&Object.getPrototypeOf(o)===Object.prototype;
function validate(b,clock){
 if(!exact(b,'expectedRevision|hash|lines|operationId|orderKey|stamp')||
    !Number.isSafeInteger(b.stamp)||!Number.isSafeInteger(clock)||Math.abs(clock-b.stamp)>60000||
    !Number.isSafeInteger(b.expectedRevision)||b.expectedRevision<0||
    typeof b.hash!=='string'||!/^[a-f0-9]{64}$/.test(b.hash)||
    !Array.isArray(b.lines)||!b.lines.length||b.lines.length>100)throw Error('Solicitud inválida');
 for(const l of b.lines){
  if(!exact(l,'index|provider|providerKey|quantity|unitCost')||!Number.isSafeInteger(l.index)||l.index<0||
    !Number.isFinite(l.quantity)||l.quantity<=0||Number(l.quantity.toFixed(2))!==l.quantity||
    !Number.isFinite(l.unitCost)||typeof l.provider!=='string'||typeof l.providerKey!=='string')throw Error('Línea inválida');
 }
}
function create({readFresh,authenticatedActor,atomicCommit,Adapter,Projection,Joint,now=Date.now}){
 const authority=Authority.create({readFresh,authenticatedActor});
 if(typeof atomicCommit!=='function'||!Adapter?.create||!Projection?.create||!Joint?.digest)throw TypeError('Falta confirmación conjunta');
 return async function confirm(body){
  let sent=false,definite=false;
  try{
   const b=structuredClone(body);
   validate(b,now());
   const {operationId,orderKey,stamp,expectedRevision}=b;
   const {uid}=await authenticatedActor();
   const auth=await authority.authorize({uid,orderKey,operationId});
   const actor=Object.freeze({uid});
   const orderPath='sisventas/ordenes/'+orderKey;
   const order=structuredClone(await readFresh(orderPath));
   // Bind expectedItem and the projection branch to one OLD. Never reuse it at commit.
   let preparing=true;
   const readOrder=async path=>preparing&&path===orderPath?structuredClone(order):readFresh(path);
   const lines=b.lines.map(l=>({...l,expectedItem:structuredClone(order.items[l.index])}));
   const adapter=Adapter.create({readFresh:readOrder,projectSale:Projection.create(),capture:()=>actor,
    current:a=>a===actor,canReceive:a=>a===actor&&auth.uid===uid,operationId:()=>operationId,now:()=>stamp,
    async compareAndUpdate(plan){
     if(sent||Joint.digest(plan)!==b.hash)throw Error('Plan divergente');
     for(const [path,value] of Object.entries(auth.preconditions)){
      if(Object.hasOwn(plan.preconditions,path)||Object.hasOwn(plan.patch,path))throw Error('Colisión');
      plan.preconditions[path]=value;
     }
     if(!order.ventaFbKey)await augment(plan,readFresh);
     const slot=Identity.path(operationId);
     if(Object.hasOwn(plan.preconditions,slot)||Object.hasOwn(plan.patch,slot))throw Error('Colisión de comprobante');
     const origin=Identity.prepare({plan,orderKey,actorUid:uid,stamp,previous:await readFresh(slot)});
     plan.preconditions[slot]=origin.expected;
     plan.patch[slot]=origin.value;
     sent=true;
     try{return await atomicCommit(plan);}
     catch(e){definite=e?.code==='SV_OC_RECEIPT_CONFLICT';throw e;}
    }});
   const handle=await adapter.prepare({orderKey,lines,expectedRevision});
   preparing=false;
   const result=await adapter.commit(handle);
   if(!sent||result.status!=='committed'||result.operationId!==operationId)throw Error('Sin acuse');
   return {committed:true,operationId};
  }catch(err){
   if(!sent||definite)throw Object.assign(Error('Recepción rechazada'),{code:'SV_OC_RECEIPT_CONFLICT',cause:err});
   throw Object.assign(Error('Verificar recepción'),{code:'SV_OC_RECEIPT_UNCONFIRMED',cause:err});
  }
 };
}
const Graph=require('./sale-delete-target-index');
const Relations=require('./sale-delete-target-projections');
const Operational=require('./operational-read-model');
const same=require('node:util').isDeepStrictEqual;
async function augment(plan,readFresh){
 const {patch,preconditions}=plan;
 async function raw(path){
  if(!Object.hasOwn(preconditions,path)){
   const v=await readFresh(path);
   if(v===undefined)throw Error('Lectura incompleta');
   preconditions[path]=structuredClone(v);
  }
  return structuredClone(preconditions[path]);
 }
 const path=Object.keys(patch).find(p=>p.startsWith('sisventas/ordenes/'));
 const r=await Relations.augment({patch,raw});
 if(!r.maintained||!patch[Graph.ROOT+'/coverage']||!patch[Graph.recordPath(path)])throw Error('Cobertura incompleta');
}
function retainedOrderRefs(path,before,after){
 const old=Graph.image(path,before),next=Graph.image(path,after);
 if(!old||!next||!same(old.tokens,next.tokens))throw Error('La anulación no puede cambiar vínculos de venta.');
 const recordId=Graph.recordPath(path).split('/').at(-1);
 return (old.tokens||[]).map(token=>Graph.ROOT+'/refs/'+token+'/'+recordId);
}
function cancellation({readFresh,authenticatedActor,atomicCommit,now}){
 if(typeof atomicCommit!=='function')throw TypeError('Falta confirmación conjunta');
 const intent=require('./purchase-receipt-annul-intent-v4').create({readFresh,authenticatedActor,now});
 return async body=>{
  if(!exact(body,'declaration|expectedHash|operationId|orderKey')||!Array.isArray(body.declaration?.quantities)||body.declaration.quantities.some(l=>!Number.isFinite(l.quantity)||Number(l.quantity.toFixed(2))!==l.quantity))throw Error('Declaración inválida');
  const prepared=await intent.prepare(structuredClone(body));
  const {operationId,records,preconditions}=prepared;
  if(prepared.status==='replay')return {status:'replay',operationId};
  if(prepared.status!=='prepared'||!records.length)throw Error('Sin propuesta');
  let plan;
  try{
   const patch={};
   const orderPath='sisventas/ordenes/'+body.orderKey;
   const source=preconditions[orderPath];
   const salePath=source.ventaFbKey&&body.declaration.kind==='incorrect-entry'?'sisventas/ventas/'+source.ventaFbKey:null;
   for(const {path,before,after} of records){
    if(!same(before,preconditions[path]))throw Error('Original divergente');
    const [,domain,key]=path.split('/'),mirror='sisventas/compras_resumen/'+domain+'/'+key;
    if(Object.hasOwn(patch,path))throw Error('Original duplicado');
    if(domain==='ventas'){
     if(path!==salePath||after._svReadOperation!==operationId||after._svReadRevision!==(before._svReadRevision??0)+1)throw Error('Venta divergente');
     patch[path]=structuredClone(after);
     continue;
    }
    const original=await readFresh(mirror);
    if(!same(original,Operational.summary(domain,before)))throw Error('Resumen desactualizado');
    preconditions[mirror]=structuredClone(original);
    Object.assign(patch,Operational.plan(path,before,after,operationId));
    patch[mirror]=Operational.summary(domain,patch[path]);
   }
   plan={patch,preconditions,operationId};
   if(salePath){
    if(!patch[salePath])throw Error('Falta reversión de costo');
    const required=structuredClone(preconditions),sources=structuredClone(patch);
    await require('./purchase-receipt-annul-projections-v4').augment(plan,readFresh);
    for(const [path,value] of Object.entries(required))if(!same(value,preconditions[path]))throw Error('Condición divergente');
    for(const [path,value] of Object.entries(sources))if(!same(value,patch[path]))throw Error('Original divergente');
    if(!patch[Graph.recordPath(salePath)]||!patch[Graph.recordPath(orderPath)]||!patch[Graph.ROOT+'/coverage'])throw Error('Cobertura incompleta');
   }else await augment(plan,readFresh);
   const refs=retainedOrderRefs(orderPath,preconditions[orderPath],patch[orderPath]);
   if(new Set([...Object.keys(preconditions),...refs]).size>64)throw Error('Demasiadas referencias de compra.');
   for(const ref of refs){
    if(patch[ref]!==true||await readFresh(ref)!==true)throw Error('Referencia de compra desactualizada.');
    preconditions[ref]=true;
   }
   for(const [slot,next] of Object.entries(prepared.originUpdates)){
    if(!preconditions[slot]||Object.hasOwn(patch,slot))throw Error('Comprobante divergente');
    patch[slot]=next;
   }
  }catch(cause){
   throw Object.assign(Error('Revisá los originales y las proyecciones de la compra.'),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409,cause});
  }
  const ack=await atomicCommit(plan);
  if(ack?.committed!==true||ack.operationId!==operationId)throw Error('Verificar anulación');
  return {status:'committed',operationId};
 };
}
module.exports={create,cancellation,retainedOrderRefs};
