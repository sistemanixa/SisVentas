'use strict';
// One host-owned SQLite connection and one authenticated session per bridge.
// No HTTP handler or fallback to the active SDK cascade.
const {isDeepStrictEqual:same}=require('node:util');
const {create,createRecovery}=require('../../cotizador/legacy-client-delete-service-v4');
const {assertActor}=require('../../cotizador/legacy-client-delete-plan-v4');
const {scope,provider,readEntry}=require('./client-delete-sqlite.cjs');
function review(){throw Object.assign(Error('Revisar la solicitud.'),{code:'SV_CLIENT_DELETE_REVIEW'});}
function closed(input,keys){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype||
    !same(Object.keys(input).sort(),keys)||keys.some(k=>typeof input[k]!=='string'||!input[k]))review();
}
function bridge({db,current,checkpoint}){
 let retired=false,busy=false,proposal=null;
 const bound=structuredClone(current());
 function context(){
  const live=current();
  if(retired||!same(live,bound)||live.databaseId!==scope.databaseId||live.cutId!==scope.cutId){
   retired=true;proposal=null;review();
  }
  assertActor(live.actor);
  return live;
 }
 context();
 const service=create({provider:provider(db,checkpoint,()=>context().actor)});
 const recovery=createRecovery({current:context,readEntry:args=>readEntry(db,args)});
 async function prepare(input){
  closed(input,['clientKey']);
  const {clientKey}=input;
  if(busy||db.isTransaction)review();
  busy=true;
  proposal=null;
  try{
   if(readEntry(db,{...context(),clientKey}))review();
   const handle=await service.prepare({clientKey});
   context();
   proposal=handle;
   return {operationId:handle.operationId,clientKey,counts:{...handle.counts}};
  }finally{busy=false;}
 }
 async function confirm(input){
  closed(input,['clientKey','operationId']);
  context();
  if(busy||db.isTransaction||!proposal||input.clientKey!==proposal.clientKey||
     input.operationId!==proposal.operationId)review();
  const handle=proposal;
  proposal=null;
  busy=true;
  try{
   const result=await service.commit(handle);
   try{context();}catch{
    throw Object.assign(Error('Verificar con la sesion original.'),{
     code:'SV_CLIENT_DELETE_UNCONFIRMED',operationId:handle.operationId});
   }
   return result;
  }finally{busy=false;}
 }
 async function resolve(input){
  closed(input,Object.hasOwn(input||{},'operationId')?['clientKey','operationId']:['clientKey']);
  if(busy||db.isTransaction)return {status:'unknown'};
  return recovery.resolve({...input});
 }
 return Object.freeze({prepare,confirm,resolve});
}
module.exports={bridge};
