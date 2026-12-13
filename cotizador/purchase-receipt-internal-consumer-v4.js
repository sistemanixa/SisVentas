'use strict';
// No endpoint, automatic installation, credentials or transport. The conditional
// driver remains a separate trusted service dependency, absent by default.
const Joint=require('./purchase-receipt-joint-v4'),F=require('./sale-financial-dependencies-model');
const same=require('node:util').isDeepStrictEqual;
const conflict=()=>Object.assign(Error('Falta una condición comprobable de recepción.'),{code:'SV_OC_RECEIPT_CONFLICT'});
const unknown=()=>Object.assign(Error('Verificá la misma recepción.'),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const path=p=>typeof p==='string'&&p.includes('/')&&!p.startsWith('/')&&!p.endsWith('/')&&p.split('/').every(k=>k&&!/[.#$\[\]]/.test(k)&&!['__proto__','prototype','constructor'].includes(k));
function create({readFresh,authenticatedActor,Adapter,Projection,Joint:binding,conditionalDriver=null,now=Date.now,windowMs=5000}={}){
 if(typeof readFresh!=='function'||typeof authenticatedActor!=='function'||!Adapter?.create||!Projection?.create||!binding?.digest||typeof now!=='function'||!Number.isSafeInteger(windowMs)||windowMs<1||windowMs>5000)throw TypeError('Puertos incompletos');
 async function execute(kind,body){
  if(!['receipt','annul'].includes(kind)||!key(body?.operationId)||!key(body?.orderKey))throw conflict();
  if(!conditionalDriver||typeof conditionalDriver.commit!=='function'||typeof conditionalDriver.resolve!=='function')throw conflict();
  const identity=await authenticatedActor();if(!key(identity?.uid)||identity.claims?.uid!==identity.uid)throw conflict();
  let submitted=false;
  const options={Adapter,Projection,Joint:binding,now,readFresh,authenticatedActor:async()=>structuredClone(identity),atomicCommit:async input=>{
   if(submitted||input.operationId!==body.operationId)throw conflict();
   const plan=structuredClone(input),preconditions=plan.preconditions,patch=plan.patch;
   if(!preconditions||!patch||typeof preconditions!=='object'||typeof patch!=='object'||Array.isArray(preconditions)||Array.isArray(patch))throw conflict();
   const orderPath='sisventas/ordenes/'+body.orderKey,marker='sisventas/config/stockFlow';
   if(!Object.hasOwn(patch,orderPath)||!Object.hasOwn(preconditions,orderPath)||!preconditions[marker]?.ready||!key(preconditions[marker].cutId)||!Object.hasOwn(preconditions,'sv_chat_roles/'+identity.uid)||!Object.hasOwn(preconditions,'sv_access_resets/'+identity.uid))throw conflict();
   const role=preconditions['sv_chat_roles/'+identity.uid]?.rol;
   if(!key(role)||!Object.hasOwn(preconditions,'sv_permisos/'+role))throw conflict();
   const targets=Object.keys(patch).sort(),reads=Object.keys(preconditions);
   if(!targets.length||!reads.length||targets.length>256||reads.length>64||targets.some(p=>!path(p))||reads.some(p=>!path(p)&&!['sv_commercial_pages_config','sv_client_accounts_config'].includes(p))||targets.some(p=>p.startsWith('sv_labor_')||p.startsWith('sv_chat_roles/')||p.startsWith('sv_permisos/')||p.startsWith('sv_access_resets/')))throw conflict();
   for(let i=0;i<targets.length;i++)for(let j=i+1;j<targets.length;j++)if(targets[j].startsWith(targets[i]+'/'))throw conflict();
   if(reads.some(p=>preconditions[p]===undefined)||targets.some(p=>patch[p]===undefined))throw conflict();
   const startedAt=now(),expiresAt=startedAt+windowMs;
   const values=await Promise.all(reads.map(p=>readFresh(p)));
   if(values.some((v,i)=>v===undefined||!same(v,preconditions[reads[i]]))||now()>=expiresAt)throw conflict();
   const request={schema:1,kind,operationId:body.operationId,orderKey:body.orderKey,actorUid:identity.uid,cutId:preconditions[marker].cutId,startedAt,expiresAt,preconditions,patch};
   request.fingerprint=F.digest({kind,operationId:request.operationId,orderKey:request.orderKey,actorUid:request.actorUid,cutId:request.cutId,preconditions,patch});
   // The driver must compare ALL preconditions including unchanged/read-only
   // paths and expiry AT APPLY, and write every target plus its exact receipt
   // indivisibly. This reread is early rejection, never the CAS guarantee.
   const matches=r=>r?.committed===true&&r.operationId===request.operationId&&r.actorUid===request.actorUid&&r.cutId===request.cutId&&r.fingerprint===request.fingerprint;
   submitted=true;
   try{const result=await conditionalDriver.commit(structuredClone(request));if(!matches(result))throw unknown();}
   catch(e){if(e?.code==='SV_OC_RECEIPT_CONFLICT')throw e;let saved;try{saved=await conditionalDriver.resolve({operationId:request.operationId,actorUid:request.actorUid,cutId:request.cutId,fingerprint:request.fingerprint});}catch{throw unknown();}if(!matches(saved))throw unknown();}
   return {committed:true,operationId:request.operationId};
  }};
  return (kind==='receipt'?Joint.create(options):Joint.cancellation(options))(structuredClone(body));
 }
 return Object.freeze({confirm:body=>execute('receipt',body),annul:body=>execute('annul',body)});
}
module.exports=Object.freeze({create});
