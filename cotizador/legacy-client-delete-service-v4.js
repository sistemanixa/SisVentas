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
function create({provider}={}){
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
  // Never return originals or accept a client-built patch. The handle is local
  // to this service instance and must be explicitly confirmed by its host.
  const handle=Object.freeze({operationId:randomUUID(),clientKey,counts:Object.freeze({...plan.counts})});
  proposals.set(handle,plan);
  return handle;
 }
 async function commit(handle){
  available();
  const plan=proposals.get(handle);
  if(!plan)throw review('proposal');
  proposals.delete(handle);
  const {clientKey,operationId}=handle;
  // A durable, unique slot per database/cut/client. Never replace an
  // unresolved slot. Recheck the slot inside conditionalCommit as well.
  const {databaseId,cutId}=plan.preconditions;
  const {uid,permissionRevision}=plan.actor;
  const request=Object.freeze({databaseId,cutId,clientKey,uid,permissionRevision,operationId,
   sourceHash:digest({actor:plan.actor,snapshot:plan.preconditions})});
  try{
   if(!isDeepStrictEqual(await provider.reserve(request),request))throw review('intent');
  }catch{throw review('intent');}
  let open=true,called=false,released=false;
  // Invoked synchronously INSIDE the provider's conditional decision. The
  // provider must serialize state changes through publication or abort on drift.
  function decide(state){
   if(!open||called)throw review('decision');
   called=true;
   const patch=Plan.revalidate({proposal:plan,actor:state?.actor,snapshot:state?.snapshot});
   released=true;
   return Object.freeze(patch);
  }
  let ack;
  try{
   ack=await provider.conditionalCommit(Object.freeze({operationId,clientKey,roots:Plan.roots,request,decide}));
  }catch{
   if(released)throw unknown(operationId);
   throw review(called?'changed':'unavailable');
  }finally{open=false;}
  if(!released)throw review('decision');
  // Only a provider that can guarantee a definitive non-commit may attest it.
  if(ack?.operationId===operationId&&ack.clientKey===clientKey&&ack.status==='aborted'&&ack.committed===false)throw review('aborted');
  if(ack?.operationId!==operationId||ack.clientKey!==clientKey||ack.status!=='committed'||ack.committed!==true)throw unknown(operationId);
  return Object.freeze({operationId,clientKey,status:'committed',committed:true,counts:handle.counts});
 }
 return Object.freeze({prepare,commit});
}
// The host supplies authenticated context and a unique read-only slot lookup.
// No proposal, originals, retry, cleanup or write port is needed after restart.
function createRecovery({current,readEntry}={}){
 async function context(clientKey){
  const {actor,databaseId,cutId}=await current();
  Plan.assertActor(actor);
  if(![databaseId,cutId,clientKey].every(validKey))throw review('scope');
  return {databaseId,cutId,clientKey,uid:actor.uid,permissionRevision:actor.permissionRevision};
 }
 async function resolve({clientKey,operationId}={}){
  try{
   const scope=Object.freeze(await context(clientKey));
   const entry=await readEntry(scope);
   if(!isDeepStrictEqual(scope,await context(clientKey)))throw review('session');
   if(entry===null)return {status:'unknown'};
   const {request,receipt}=entry;
   const id=request.operationId,sourceHash=request.sourceHash;
   if(typeof id!=='string'||!/^([0-9a-f]{8})-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)||
      typeof sourceHash!=='string'||!/^([0-9a-f]{64})$/.test(sourceHash)||
      !isDeepStrictEqual(request,{...scope,operationId:id,sourceHash}))throw review('intent');
   if(operationId!==undefined&&operationId!==id)return {status:'unknown'};
   if(receipt===null)return {operationId:id,status:'unknown'};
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
   const snapshot=await inspect(Object.freeze({clientKey,roots:View.roots}));
   if(snapshot?.databaseId!==before.databaseId||snapshot.cutId!==before.cutId||
      !isDeepStrictEqual(before,scope()))throw review('scope');
   return View.preview({clientKey,actor:before.actor,snapshot});
  }catch{throw review('preview');}
 };
}
module.exports=Object.freeze({create,createRecovery,createPreview});
