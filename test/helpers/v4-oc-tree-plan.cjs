'use strict';
// Capture the existing coordinated provider's synchronous decision without
// publishing it. The only persistent mutation belongs to the receiver.
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,parts}=require('../../cotizador/labor-guard');
const Provider=require('../../cotizador/purchase-receipt-conditional-provider-v4');
const Shape=require('../../cotizador/purchase-exterior-source-shape-authority');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const must=v=>{if(!v)throw Object.assign(Error('Lote OC incompleto'),{code:'SV_OC_RECEIPT_CONFLICT'});};
async function plan({coordinatedSession,initial,readPoint,databaseId,cutId,identity,current,purpose,intent,Adapter,Projection,Joint}){
 const {orderKey,operationId}=intent,actorUid=identity.uid;
 const opId='oc4_'+digest([actorUid,orderKey,operationId]),receipt='sv_labor_receipts/'+opId;
 const old={},writes={},draft=structuredClone(initial),start=Date.now();
 let ack;
 function read(p){
  parts(p);
  if(!Object.hasOwn(old,p))old[p]=readPoint?readPoint(p):get(initial,p);
  if(readPoint)return require('../../cotizador/client-history-projections').overlay(p,old[p],writes);
  return get(draft,p);
 }
 const one=id=>{must(id===operationId&&!read(receipt));return null;};
 const store={databaseId,snapshot:()=>({read,one,close(){}}),
  atomic:fn=>fn({read,one,write(p,v){must(!ack&&!Object.hasOwn(writes,p));read(p);writes[p]=structuredClone(v);set(draft,p,v);},
   insert(value){must(!ack);ack=structuredClone(value);}})};
 const server=Provider.create({coordinatedSession,store,authenticatedActor:async()=>structuredClone(identity),
  current:actor=>same(current(),actor.claims),databaseId,cutId,Adapter,Projection,Joint});
 await server.send(purpose,intent);
 must(ack?.committed&&ack.operationId===operationId&&ack.actorUid===actorUid&&ack.kind===purpose&&ack.orderKey===orderKey);
 must(old['sv_client_history/v1/state']?.ready===true&&old['sv_client_history_config']?.ready===true&&
  old['sv_sale_financial_dependencies/v1/coverage']&&Object.keys(writes).some(p=>p.startsWith('sv_purchase_receipt_origins/v1/')));
 const patch={};
 for(const [p,v]of Object.entries(writes)){
  if(/^sv_(commercial_pages|client_accounts)\/v1\//.test(p)&&same(old[p],v))continue;
  patch[p]=v;
 }
 // A parent equality is stronger than its individual descendants. Only use
 // already present, bounded search buckets; never replace an OLD by a hash.
 // Point readers only assemble values already captured. The receiver checks
 // the exact set of descendants inside its transaction before applying.
 if(readPoint&&Object.keys(old).length>320){
  const groups=new Map();
  for(const p of Object.keys(old)){
   if(!/^sv_(commercial_pages|client_accounts)\/v1\/search(ByStatus)?\//.test(p))continue;
   const bucket=p.split('/').slice(0,4).join('/');
   if(!groups.has(bucket))groups.set(bucket,[]);
   groups.get(bucket).push(p);
  }
  for(const [bucket,paths] of groups){
   if(paths.length<2||paths.includes(bucket))continue;
   const subset={};
   for(const path of paths)if(old[path]!==null)set(subset,path,old[path]);
   const value=get(subset,bucket);
   if(!value||Buffer.byteLength(JSON.stringify(value))>16384)continue;
   if(!readPoint.exactSearch?.(bucket,value))continue;
   old[bucket]=value;
   for(const path of paths)delete old[path];
  }
 }
 if(!readPoint&&Object.keys(old).length>318){
  for(const p of Object.keys(old)){
   if(!/^sv_(commercial_pages|client_accounts)\/v1\/search(ByStatus)?\//.test(p))continue;
   const bucket=p.split('/').slice(0,4).join('/');
   const value=get(initial,bucket);
   if(!value||Buffer.byteLength(JSON.stringify(value))>16384)continue;
   if(bucket!==p){old[bucket]=value;delete old[p];}
  }
 }
 const profile=old['sv_chat_roles/'+actorUid],role=profile.rol,permissionRevision=old['sv_permisos/'+role].indiceRevision;
 const lease={opId,actorUid,mode:'user',fence:randomUUID(),expiresAt:start+5000,
  digest:digest({operationId,patch,preconditions:old})};
 const result={committed:true,operationId};
 patch[receipt]={digest:lease.digest,actorUid,fence:lease.fence,result,confirmedAt:Date.now()};
 patch.sv_labor_guard=null;old.sv_labor_guard=lease;
 const body={schema:1,purpose,actorUid,role,permissionRevision,accessVersion:identity.claims.svAccessVersion,
  operationId,cutId,orderKey,lease,preconditions:old,patch};
 must(Object.keys(old).length<=320&&Object.keys(patch).length<=256&&Buffer.byteLength(JSON.stringify(body))<=262144);
 const actor={uid:actorUid,claims:identity.claims,mode:'user',operation:'oc-receipt-standalone-v4',opId,role,permissionRevision,
  clientAccountsWriterVersion:1,clientHistoryWriterVersion:1,saleFinancialWriterVersion:1,saleDeleteRelationsWriterVersion:1,
  purchaseSourceShapeProof:Shape.prepare(Shape.entries(writes),patch,lease)};
 return {actor,frame:{...body,frameHash:digest(body)}};
}
module.exports={plan};
