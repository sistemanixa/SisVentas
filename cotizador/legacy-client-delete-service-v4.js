'use strict';
// Isolated proposal only. The host owns the authenticated context, coverage of
// originals and derived state, and atomicity. No fallback I/O or registration.
const {digest}=require('./labor-guard');
const {isDeepStrictEqual}=require('node:util');
const Plan=require('./legacy-client-delete-plan-v4');
const {randomUUID}=require('node:crypto');
const review=reason=>Object.assign(Error('Revisá la eliminación del cliente.'),{code:'SV_CLIENT_DELETE_REVIEW',reason});
const unknown=operationId=>Object.assign(Error('Verificá el resultado antes de continuar.'),{code:'SV_CLIENT_DELETE_UNCONFIRMED',operationId});
const validKey=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const {validWitness,verifiedReceipt}=require('./legacy-client-delete-proof-v4');
function create({provider,requireBackup=false,checkContext}={}){
 const proposals=new WeakMap();
 function available(){
  if(typeof provider?.reserve!=='function'||typeof provider?.inspect!=='function'||typeof provider?.conditionalCommit!=='function')throw review('provider');
 }
 async function prepare({clientKey}={}){
  available();
  if(!validKey(clientKey))throw review('client');
  let state;
  try{state=await provider.inspect({clientKey,roots:Plan.roots});}catch{throw review('snapshot');}
  const plan=Plan.prepare({clientKey,actor:state?.actor,snapshot:state?.snapshot});
  if(requireBackup)checkContext(plan.actor,plan.preconditions);
  // Never return originals or accept a client-built patch. The handle is local
  // to this service instance and must be explicitly confirmed by its host.
  const handle=Object.freeze({operationId:randomUUID(),clientKey,counts:Object.freeze({...plan.counts})});
  const witness=state.witness===undefined?undefined:structuredClone(state.witness);
  if((requireBackup||witness!==undefined)&&!validWitness(witness))throw review('witness');
  proposals.set(handle,{plan,witness});
  return handle;
 }
 async function commit(handle){
  available();
  const proposal=proposals.get(handle);
  if(!proposal)throw review('proposal');
  const {plan,witness}=proposal;
  proposals.delete(handle);
  const {clientKey,operationId}=handle;
  // A durable, unique slot per database/cut/client. Never replace an
  // unresolved slot. Recheck the slot inside conditionalCommit as well.
  const {databaseId,cutId}=plan.preconditions;
  const {uid,permissionRevision}=plan.actor;
  const request=Object.freeze({databaseId,cutId,clientKey,uid,permissionRevision,operationId,
   sourceHash:digest({actor:plan.actor,snapshot:plan.preconditions}),
   ...(witness?{witness:Object.freeze(witness)}:{})});
  try{
   if(!isDeepStrictEqual(await provider.reserve(request),request))throw review('intent');
  }catch{throw review('intent');}
  let open=true,called=false,released=false;
  // Invoked synchronously INSIDE the provider's conditional decision. The
  // provider must serialize state changes through publication or abort on drift.
  function decide(state){
   if(!open||called)throw review('decision');
   called=true;
   if(requireBackup)checkContext(plan.actor,plan.preconditions);
   if(!isDeepStrictEqual(state?.witness,witness))throw review('changed');
   const patch=Plan.revalidate({proposal:plan,actor:state?.actor,snapshot:state?.snapshot});
   released=true;
   return Object.freeze(patch);
  }
  let ack;
  try{
   if(requireBackup)checkContext(plan.actor,plan.preconditions);
   ack=await provider.conditionalCommit(Object.freeze({operationId,clientKey,roots:Plan.roots,request,decide}));
  }catch{
   if(released)throw unknown(operationId);
   throw review(called?'changed':'unavailable');
  }finally{open=false;}
  if(!released)throw review('decision');
  // Only a provider that can guarantee a definitive non-commit may attest it.
  if(ack?.operationId===operationId&&ack.clientKey===clientKey&&ack.status==='aborted'&&ack.committed===false)throw review('aborted');
  if(ack?.operationId!==operationId||ack.clientKey!==clientKey||ack.status!=='committed'||ack.committed!==true)throw unknown(operationId);
  if(requireBackup){
   try{
    const saved=await provider.readEntry({databaseId,cutId,clientKey});
    if(!isDeepStrictEqual(saved?.request,request)||!verifiedReceipt(saved,plan.actor)||
       saved.receipt.count!==Object.keys(plan.patch).length)throw unknown(operationId);
   }catch{throw unknown(operationId);}
  }
  return Object.freeze({operationId,clientKey,status:'committed',committed:true,counts:handle.counts});
 }
 return Object.freeze({prepare,commit});
}
// The host supplies authenticated context and a unique read-only slot lookup.
// No proposal, originals, retry, cleanup or write port is needed after restart.
function createRecovery({current,readEntry,requireBackup=false}={}){
 async function context(clientKey){
  const {actor,databaseId,cutId}=await current();
  Plan.assertActor(actor);
  if(![databaseId,cutId,clientKey].every(validKey))throw review('scope');
  return {scope:{databaseId,cutId,clientKey,uid:actor.uid,permissionRevision:actor.permissionRevision},actor:structuredClone(actor)};
 }
 async function resolve({clientKey,operationId}={}){
  try{
   const before=await context(clientKey),{scope,actor}=before;
   const entry=await readEntry(Object.freeze(scope));
   if(!isDeepStrictEqual(before,await context(clientKey)))throw review('session');
   if(entry===null)return {status:'unknown'};
   const {request,receipt}=entry;
   const id=request.operationId,sourceHash=request.sourceHash;
   if(typeof id!=='string'||!/^([0-9a-f]{8})-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)||
      typeof sourceHash!=='string'||!/^([0-9a-f]{64})$/.test(sourceHash)||
      !isDeepStrictEqual(request,{...scope,operationId:id,sourceHash,
       ...(validWitness(request.witness)?{witness:request.witness}:{})}))throw review('intent');
   if(operationId!==undefined&&operationId!==id)return {status:'unknown'};
   if(receipt===null)return {operationId:id,status:'unknown'};
   if((requireBackup||request.witness)&&!verifiedReceipt(entry,actor))throw review('receipt');
   if(receipt.operationId!==id||receipt.clientKey!==clientKey||receipt.committed!==true||
      receipt.status!=='committed'||receipt.requestHash!==digest(request))throw review('receipt');
   return {operationId:id,clientKey,status:'committed',committed:true};
  }catch{return {status:'review'};}
 }
 return Object.freeze({resolve});
}
// Independent read port. No write provider, proposal map or receipt access.
function createPreview({current,inspect}={}){
 const View=require('./client-dependencies-preview-v4');
 function scope(){
  const live=structuredClone(current());
  Plan.assertActor(live.actor);
  if(!validKey(live.databaseId)||!validKey(live.cutId))throw review('scope');
  return live;
 }
 return async function preview(input){
  try{
   if(!input||!isDeepStrictEqual(Object.keys(input),['clientKey']))throw review('input');
   const {clientKey}=input;
   if(!validKey(clientKey))throw review('client');
   const before=scope();
   const snapshot=await inspect(Object.freeze({clientKey,roots:Plan.roots}));
   if(snapshot?.databaseId!==before.databaseId||snapshot.cutId!==before.cutId||
      !isDeepStrictEqual(before,scope()))throw review('scope');
   return View.preview({clientKey,actor:before.actor,snapshot});
  }catch{throw review('preview');}
 };
}
// Explicit opt-in. Never infer recovery support from a successful legacy ACK.
function createRecoverable({provider:ports,current}={}){
 if(typeof current!=='function'||!ports)throw review('provider');
 const provider={};
 for(const method of ['inspect','reserve','conditionalCommit','readEntry','conditionalRestore','readRestore']){
  const fn=Object.getOwnPropertyDescriptor(ports,method)?.value;
  if(typeof fn!=='function')throw review('provider');
  provider[method]=fn;
 }
 Object.freeze(provider);
 function context(){
  const live=structuredClone(current());
  Plan.assertActor(live.actor);
  if(!validKey(live.databaseId)||!validKey(live.cutId)||!Number.isSafeInteger(live.epoch)||live.epoch<0)throw review('scope');
  return live;
 }
 const bound=context();
 let retired=false;
 function check(){
  try{
   if(retired||!isDeepStrictEqual(context(),bound))throw review('session');
   return bound;
  }catch{retired=true;throw review('session');}
 }
 function requireRef(input,withId=true){
  if(!input||Object.getPrototypeOf(input)!==Object.prototype||
     Reflect.ownKeys(input).length!==(withId?2:1))throw review('reference');
  const clientKey=Object.getOwnPropertyDescriptor(input,'clientKey')?.value;
  if(!validKey(clientKey))throw review('reference');
  if(!withId)return Object.freeze({clientKey});
  const operationId=Object.getOwnPropertyDescriptor(input,'operationId')?.value;
  if(!validKey(operationId)||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(operationId))throw review('reference');
  return Object.freeze({clientKey,operationId});
 }
 const reader=createRecovery({current:check,readEntry:q=>provider.readEntry(q),requireBackup:true});
 const raw=create({provider,requireBackup:true,checkContext(actor,snapshot){
  const live=check();
  if(!isDeepStrictEqual(actor,live.actor)||snapshot.databaseId!==live.databaseId||snapshot.cutId!==live.cutId)throw review('scope');
 }});
 async function prepare(input){
  check();
  const h=await raw.prepare(requireRef(input,false));
  check();
  return h;
 }
 async function commit(handle){
  check();
  const ack=await raw.commit(handle);
  try{check();}catch{throw unknown(handle.operationId);}
  return ack;
 }
 async function restoreStatus(ref){
  const live=check();
  const result=await provider.readRestore(ref);
  check();
  const {request,receipt,marker}=result;
  if(!verifiedReceipt(result,live.actor)||!isDeepStrictEqual(request,{...ref,databaseId:live.databaseId,cutId:live.cutId,
   uid:live.actor.uid,permissionRevision:live.actor.permissionRevision,witness:request.witness,sourceHash:request.sourceHash})||
   typeof request.sourceHash!=='string'||!/^[0-9a-f]{64}$/.test(request.sourceHash))throw review('receipt');
  if(marker===null)return {status:'not-restored'};
  const status={...ref,status:'restored',restored:true,count:receipt.count};
  if(!isDeepStrictEqual(marker,{...status,sealHash:receipt.sealHash,requestHash:receipt.requestHash}))throw review('restore');
  return status;
 }
 async function resolveRestore(input){
  try{const result=await restoreStatus(requireRef(input));check();return result;}catch{return {status:'review'};}
 }
 async function resolve(input){
  try{
   check();
   const result=await reader.resolve(requireRef(input,Object.hasOwn(input,'operationId')));
   check();
   return result;
  }catch{return {status:'review'};}
 }
 let restoring=false;
 async function restore(input){
  check();
  if(restoring)throw review('restore');
  restoring=true;
  try{return await restoreOnce(requireRef(input));}finally{restoring=false;}
 }
 async function restoreOnce(ref){
  const prior=await resolveRestore(ref);
  if(prior.status==='review')throw review('restore');
  check();
  if(prior.restored)return prior;
  try{
   const ack=await provider.conditionalRestore(ref);
   check();
   const result=await restoreStatus(ref);
   check();
   if(result.restored&&isDeepStrictEqual(ack,result))return result;
  }catch(e){
   if(e?.code==='SV_CLIENT_RESTORE_REVIEW')throw review('restore');
  }
  throw Object.assign(Error('Verificá la recuperación antes de continuar.'),{
   code:'SV_CLIENT_RESTORE_UNCONFIRMED',operationId:ref.operationId});
 }
 return Object.freeze({prepare,commit,resolve,resolveRestore,restore});
}
module.exports=Object.freeze({create,createRecovery,createPreview,createRecoverable});
