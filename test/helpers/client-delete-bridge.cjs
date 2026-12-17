'use strict';
// One host-owned SQLite connection and one authenticated session per bridge.
// No HTTP handler or fallback to the active SDK cascade.
const {isDeepStrictEqual:same}=require('node:util');
const {create,createRecovery,createPreview}=require('../../cotizador/legacy-client-delete-service-v4');
const {assertActor}=require('../../cotizador/legacy-client-delete-plan-v4');
const {scope,provider,readEntry,snapshot}=require('./client-delete-sqlite.cjs');
function review(){throw Object.assign(Error('Revisar la solicitud.'),{code:'SV_CLIENT_DELETE_REVIEW'});}
function closed(input,keys){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype||
    !same(Object.keys(input).sort(),keys)||keys.some(k=>typeof input[k]!=='string'||!input[k]))review();
}
function bridge({db,current,checkpoint}){
 let retired=false,busy=false,proposal=null;
 const bound=structuredClone(current());
 function context(){
  if(retired)review();
  try{
   const live=structuredClone(current());
   if(!same(live,bound)||live.databaseId!==scope.databaseId||live.cutId!==scope.cutId)review();
   assertActor(live.actor);
   return live;
  }catch{
   // Losing the host's authority witness invalidates this bridge permanently.
   retired=true;proposal=null;review();
  }
 }
 context();
 const service=create({provider:provider(db,checkpoint,()=>context().actor)});
 const recovery=createRecovery({current:context,readEntry:args=>readEntry(db,{...args,actor:context().actor})});
 const readPreview=createPreview({current:context,inspect:({roots})=>snapshot(db,roots).snapshot});
 async function preview(input){
  closed(input,['clientKey']);
  context();
  if(busy||db.isTransaction)review();
  busy=true;
  proposal=null;
  try{
   // SQLite data_version covers other connections. total_changes covers this one.
   const version=()=>db.prepare('SELECT total_changes() AS local,data_version AS external FROM pragma_data_version').get();
   const start=version();
   const view=await readPreview(input);
   context();
   if(db.isTransaction||!same(start,version()))review();
   return view;
  }finally{busy=false;}
 }
 async function prepare(input){
  closed(input,['clientKey']);
  const {clientKey}=input;
  if(busy||db.isTransaction)review();
  busy=true;
  proposal=null;
  try{
   const live=context();
   let existing;
   try{existing=readEntry(db,{...live,clientKey});}catch{review();}
   if(existing)review();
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
  // Even an overlapping lookup must observe a revoked session before COMMIT.
  try{context();}catch{return {status:'review'};}
  if(busy||db.isTransaction)return {status:'unknown'};
  const result=await recovery.resolve({...input});
  try{context();}catch{return {status:'review'};}
  return result;
 }
 return Object.freeze({prepare,confirm,resolve,preview});
}
module.exports={bridge};
