'use strict';
// Internal, trusted-provider contract. No routes, storage, credentials or UI.
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Plan=require('./legacy-client-delete-plan-v4');
const check=ok=>{if(!ok)throw Object.assign(Error('Revisá el comprobante del cliente.'),{code:'SV_CLIENT_DELETE_REVIEW'});};
const key=s=>typeof s==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(s)&&!['constructor','prototype','__proto__'].includes(s);
const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
function validWitness(w){
 return w!=null&&typeof w==='object'&&same(Object.keys(w).sort(),['instance','revision'])&&
  key(w.instance)&&Number.isSafeInteger(w.revision)&&w.revision>=0;
}
function receiptBody(request,count,actor,sealHash){
 Plan.assertActor(actor);
 check(actor.uid===request.uid&&actor.permissionRevision===request.permissionRevision&&
  Number.isSafeInteger(count)&&count>0&&validWitness(request.witness)&&hash(sealHash));
 const body={operationId:request.operationId,clientKey:request.clientKey,status:'committed',
  committed:true,count,requestHash:digest(request),sealHash};
 return {...body,contextHash:digest({principal:actor,body})};
}
function verifiedReceipt({request,receipt},actor){
 return same(receipt,receiptBody(request,receipt.count,actor,receipt.sealHash));
}
function receiptFor(request,count,actor,seal){
 const {instance,revision,rawHash,afterSources,afterIndexes}=seal;
 check(same(seal,{instance,revision,rawHash,afterSources,afterIndexes})&&
  instance===request.witness.instance&&Number.isSafeInteger(revision)&&revision>request.witness.revision&&
  [rawHash,afterSources,afterIndexes].every(hash));
 return receiptBody(request,count,actor,digest(seal));
}
function verify({request,receipt,seal,raw,actor,instance}){
 check(typeof raw==='string'&&digest(raw)===seal.rawHash&&instance===seal.instance);
 check(same(receipt,receiptFor(request,receipt.count,actor,seal)));
 const backup=JSON.parse(raw);
 check(backup.schema===1&&backup.id===request.operationId&&backup.requestHash===digest(request)&&
  hash(backup.priorIndexes)&&Array.isArray(backup.removed)&&backup.removed.length===receipt.count);
 const seen=new Set();
 for(const pair of backup.removed){
  check(Array.isArray(pair)&&pair.length===2&&typeof pair[0]==='string'&&typeof pair[1]==='string');
  const [path,row]=pair,parts=path.split('/');
  check(parts.length===3&&parts[0]==='sisventas'&&
   ['clientes','ventas','pagos','presupuestos','ordenes_trabajo'].includes(parts[1])&&
   key(parts[2])&&!seen.has(path));
  if(parts[1]==='clientes')check(parts[2]===request.clientKey);
  const record=JSON.parse(row);
  check(record!==null&&typeof record==='object'&&!Array.isArray(record));
  seen.add(path);
 }
 check(seen.has('sisventas/clientes/'+request.clientKey));
 return backup;
}
// Called inside the provider transaction over the reconstructed pre-delete cut.
function verifyReconstruction({request,actor,snapshot,backup}){
 check(digest({actor,snapshot})===request.sourceHash);
 const plan=Plan.prepare({actor,clientKey:request.clientKey,snapshot});
 check(same(Object.keys(plan.patch).sort(),backup.removed.map(([path])=>path)));
}
module.exports=Object.freeze({validWitness,verifiedReceipt,receiptFor,verify,verifyReconstruction});
