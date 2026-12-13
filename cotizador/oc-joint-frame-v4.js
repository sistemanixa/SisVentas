'use strict';
// Server-side consistency boundary only. It confers no write authority.
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
function prepare({plan,recomputed,snapshot,lease,now}){
 const fail=()=>{throw Error('Confirmación de compra inconsistente.');};
 if(!same(plan,recomputed)||!(snapshot instanceof Map)||!lease?.fence||
    !Number.isSafeInteger(now)||!Number.isSafeInteger(lease.expiresAt)||now>=lease.expiresAt)fail();
 const {operationId,patch,preconditions,actor}=recomputed;
 const paths=Object.keys(patch);
 const orders=paths.filter(p=>/^sisventas\/ordenes\/[^/]+$/.test(p));
 if(orders.length!==1||!actor?.uid||!operationId||lease.mode!=='server'||lease.actorUid!=='sv-labor-service')fail();
 const id='oc4_'+digest([actor.uid,orders[0].split('/')[2],operationId]);
 if(lease.opId!==id||lease.digest!==digest({operationId,patch,preconditions}))fail();
 if(snapshot.size!==Object.keys(preconditions).length)fail();
 for(const [path,old] of Object.entries(preconditions)){
  if(old===undefined||!snapshot.has(path)||!same(snapshot.get(path),old))fail();
 }
 for(const p of paths){
  if(p.startsWith('sv_labor_guard')||p.startsWith('sv_labor_receipts')||
     patch[p]===undefined||paths.some(other=>other.startsWith(p+'/')))fail();
 }
 const ack={committed:true,operationId};
 const receiptPath='sv_labor_receipts/'+id;
 const receipt={fence:lease.fence,digest:lease.digest,actorUid:lease.actorUid,result:ack,confirmedAt:now};
 const expected={...preconditions,sv_labor_guard:lease,[receiptPath]:null};
 const writes={...patch,[receiptPath]:receipt,sv_labor_guard:null};
 return structuredClone({expected,writes,receiptPath,ack});
}
// The storage engine must supply the snapshot and apply the decision indivisibly.
// Never pass remote GET results here and perform a later unconditional update.
function decision(frame){
 const {expected,writes}=structuredClone(frame);
 const paths=Object.freeze(Object.keys(expected));
 return Object.freeze({paths,apply(current,serverTime){
  if(!(current instanceof Map)||current.size!==paths.length||
     !Number.isSafeInteger(serverTime)||serverTime>=expected.sv_labor_guard.expiresAt||
     !paths.every(path=>current.has(path)&&same(current.get(path),expected[path])))return null;
  return structuredClone(writes);
 }});
}
module.exports=Object.freeze({prepare,decision});
