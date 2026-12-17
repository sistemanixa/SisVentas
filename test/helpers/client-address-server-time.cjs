'use strict';
// Exclusivo del laboratorio. El recibo de confirmación debe proceder de una lectura
// independiente y confiable. El cálculo local no autentica esa lectura.
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('../../cotizador/labor-guard');
const stamp=()=>({'.sv':'timestamp'});
const instant=x=>Number.isSafeInteger(x)&&x>0;
const eventPath=(key,id)=>'sv_ot_fields_audit/'+key+'/'+id;
function check(ok,reason='receipt'){
 if(!ok)throw Object.assign(Error('Comprobante de domicilio no verificable.'),{code:'SV_CLIENT_ADDRESS_TRIAL',reason});
}
function eventHash(key,event){
 return digest({domain:'client-address-event-v2',key,event:{...event,at:stamp()}});
}
function recordHash(record,receipt){
 return digest({domain:'client-address-receipt-v2',record:{...record,at:stamp()},
  actorUid:receipt.actorUid,operation:receipt.result.id,fence:receipt.fence,request:receipt.digest});
}
function prepare(batch,ticket){
 const out=structuredClone(batch),{id,scope}=ticket;
 const record=out['sv_client_address_trial/'+id],receipt=out['sv_labor_receipts/'+id];
 check(record&&receipt&&record.id===id&&receipt.result?.id===id&&receipt.actorUid===record.uid&&
  receipt.digest===ticket.hash&&receipt.result.recordHash===digest(record)&&same(record.scope,scope)&&
  !Object.hasOwn(record,'proofVersion')&&instant(record.at)&&instant(receipt.confirmedAt)&&
  typeof receipt.fence==='string'&&receipt.fence.length>0&&out.sv_labor_guard===null);
 const keys=scope.orders;
 check(Array.isArray(keys)&&keys.length>0&&new Set(keys).size===keys.length&&
  same(Object.keys(record.events).sort(),[...keys].sort())&&
  same(Object.keys(out).filter(p=>p.startsWith('sv_ot_fields_audit/')).sort(),keys.map(k=>eventPath(k,id)).sort()),'event');
 for(const key of keys){
  const event=out[eventPath(key,id)];
  check(event?.uid===record.uid&&event.id===id&&event.group==='direccion'&&
   event.at===record.at&&digest(event)===record.events[key],'event');
  record.events[key]=eventHash(key,event);
  event.at=stamp();
 }
 record.proofVersion=2;
 record.at=stamp();
 receipt.confirmedAt=stamp();
 receipt.result.recordHash=recordHash(record,receipt);
 return out;
}
function recover({review,record,receipt,image,anchor}){
 check(record?.proofVersion===2&&same(receipt,anchor)&&instant(receipt.confirmedAt)&&
  record.at===receipt.confirmedAt&&record.permissionRevision===review.actor.revision&&
  receipt.result.recordHash===recordHash(record,receipt));
 const keys=review.scope.orders;
 check(keys.length>0&&same(Object.keys(record.events).sort(),[...keys].sort()),'event');
 for(const key of keys){
  const event=image.sv_ot_fields_audit?.[key]?.[review.id];
  check(event?.uid===review.actor.uid&&event.id===review.id&&event.at===receipt.confirmedAt&&
   eventHash(key,event)===record.events[key],'event');
 }
}
module.exports={prepare,recover};
