'use strict';
// Standalone local protocol study. Only the trusted planner can issue a ticket.
// No schema-1 consumer or remote writer accepts this envelope.
const {isDeepStrictEqual:same}=require('node:util');
const {sign,verify,randomUUID}=require('node:crypto');
const {parts,digest}=require('../../cotizador/labor-guard');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const Provider=require('../../cotizador/purchase-receipt-conditional-provider-v4');
const Cut=require('../../cotizador/purchase-coordinated-cut-v4');
const {overlay}=require('../../cotizador/client-history-projections');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {base}=require('./oc-integral-sqlite.cjs');
const check=(ok,reason)=>{if(!ok)throw Error(reason);};
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const search=/^sv_(?:commercial_pages|client_accounts)\/v1\/search(?:ByStatus)?\//;
const cutId='fixture-cut';
const message=body=>Buffer.from(JSON.stringify(['oc-search-blocks-v2',base,digest(body)]));
function pack(old){
 const general={},groups=new Map();
 for(const path of Object.keys(old).sort()){
  if(!search.test(path)){general[path]=old[path];continue;}
  const k=parts(path),prefix=k.slice(0,4).join('/');
  check(k.length>=6&&k.length<=7,'term');
  if(!groups.has(prefix))groups.set(prefix,[]);
  groups.get(prefix).push([k.slice(4).join('/'),old[path]]);
 }
 return {general,blocks:Array.from(groups,([prefix,terms])=>({prefix,terms}))};
}
function expand({general,blocks}){
 check(blocks.length<=8&&Object.keys(general).length+blocks.length<=320,'slots');
 const old={...general};
 let n=0,last='';
 for(const b of blocks){
  check(b.prefix>last&&parts(b.prefix).length===4&&search.test(b.prefix+'/')&&bytes(b)<=16384,'prefix');
  last=b.prefix;
  check(b.terms.length>0&&b.terms.length<=64,'count');
  for(const [suffix,value] of b.terms){
   const path=b.prefix+'/'+suffix;
   check(++n<=320&&value!==undefined&&!Object.hasOwn(old,path),'term');
   old[path]=value;
  }
 }
 check(same(pack(old),{general,blocks}),'canonical');
 return old;
}
function point(tx,p){
 const k=parts(p);
 check(k.length>1||/^sv_[a-z_]+_config$/.test(p)||['sv_purchase_pending','sv_purchase_commercial_active','sv_labor_guard'].includes(p),'root');
 check(!search.test(p)||k.length>=6,'broad search');
 if(p==='sv_purchase_pending'){check(tx.hasPending()===false,'pending');return null;}
 const v=tx.read(p);check(v!==undefined,'missing read');return v;
}
async function prepare(x,purpose,input){
 const {file,sessionId,current,storeFactory=Store.open}=x,claims=structuredClone(current()),actor={uid:claims.uid,claims};
 const intent=structuredClone(input),{operationId:id,orderKey}=intent,start=Date.now();
 check(['receipt','annul'].includes(purpose)&&claims.uid==='u'&&claims.svAccessVersion===1,'actor');
 const {publicKey,privateKey}=x.keys[purpose],db=storeFactory(file,base),view=db.snapshot();
 const opId='oc4_'+digest([actor.uid,orderKey,id]),receipt='sv_labor_receipts/'+opId;
 const old={},writes={};let ack;
 const live=()=>same(x.current(),claims)&&x.sessionId===sessionId;
 function read(p){
  if(!Object.hasOwn(old,p))old[p]=point(view,p);
  return overlay(p,old[p],writes);
 }
 const one=key=>{check(key===id&&!view.one(id)&&read(receipt)===null,'duplicate');return null;};
 try{
  const store={databaseId:base,snapshot:()=>({read,one,close(){}}),atomic:fn=>fn({read,one,
   write(p,v){check(!ack&&!Object.hasOwn(writes,p),'duplicate write');read(p);writes[p]=structuredClone(v);},
   insert(v){check(!ack,'duplicate ack');ack=structuredClone(v);}})};
  await Provider.create({store,databaseId:base,cutId,coordinatedSession:sessionId,authenticatedActor:async()=>structuredClone(actor),
   current:a=>live()&&same(a,actor),Adapter,Projection,Joint}).send(purpose,intent);
  check(ack?.committed&&ack.operationId===id&&ack.kind===purpose&&ack.orderKey===orderKey&&ack.actorUid===actor.uid,'decision');
 }finally{view.close();db.close();}
 const patch={};
 for(const [p,v]of Object.entries(writes)){
  if(/^sv_(commercial_pages|client_accounts)\/v1\//.test(p)&&same(old[p],v))continue;
  check(Object.hasOwn(old,p),'coverage');patch[p]=v;
 }
 check(old.sv_labor_guard===null&&old[receipt]===null&&old['sv_client_history/v1/state']?.ready===true&&
  old['sv_sale_financial_dependencies/v1/coverage']&&Object.keys(patch).some(p=>p.startsWith('sv_purchase_receipt_origins/v1/')),'indexes');
 const conditions=pack(old);
 check(same(expand(conditions),old),'loss');
 const lease={opId,actorUid:actor.uid,fence:randomUUID(),mode:'user',expiresAt:start+5000,
  digest:digest([purpose,claims,sessionId,conditions,patch,ack])};
 patch[receipt]={digest:lease.digest,actorUid:actor.uid,fence:lease.fence,result:{committed:true,operationId:id},confirmedAt:Date.now()};
 patch.sv_labor_guard=null;
 const body={schema:2,cutId,sessionId,claims,purpose,id,orderKey,conditions,patch,lease,ack};
 const ticket={body,signature:sign(null,message(body),privateKey).toString('base64')};
 check(bytes(ticket)<=262144&&Object.keys(patch).length<=256,'budget');
 const pin=digest(body);
 const backup=x.f4Archive===true?seal(ticket,privateKey):null;
 function commit(candidate){
  const envelope=structuredClone(candidate);
  check(bytes(envelope)<=262144,'budget');
  check(same(Object.keys(envelope).sort(),['body','signature'])&&typeof envelope.signature==='string','envelope');
  const {body:b,signature}=envelope;
  check(live()&&b.schema===2&&verify(null,message(b),publicKey,Buffer.from(signature,'base64')),'signature');
  check(signature===ticket.signature&&digest(b)===pin&&same(b,body),'binding');
  const expected=expand(b.conditions);
  check(same(expected,old),'coverage');
  const writer=storeFactory(file,base);
  try{return writer.atomic(tx=>{
   check(live()&&Date.now()<lease.expiresAt,'expired');
   check(!tx.one(id)&&tx.read('sv_labor_guard')===null,'busy');
   for(const [path,value] of Object.entries(expected))check(same(point(tx,path),value),'stale '+path);
   Cut.requireCut(p=>expected[p],sessionId);Cut.requireFreeId(p=>expected[p],id);
   const archive=(backup?'_local_oc/backups/':'_local_oc/v2/')+digest(id);
   check(tx.read(archive)===null,'archive');
   tx.write('sv_labor_guard',lease);
   tx.write(archive,JSON.stringify(backup||{body:b,signature}));
   for(const [p,v] of Object.entries(b.patch))tx.write(p,v);
   tx.insert(backup?{operationId:id,hash:digest(backup),frameHash:backup.frame.frameHash}:b.ack);
   check(live()&&Date.now()<lease.expiresAt&&tx.read('sv_labor_guard')===null&&same(tx.read(receipt),patch[receipt]),'final');
   return {committed:true,operationId:id,status:'committed'};
  });}finally{writer.close();}
 }
 return {ticket:structuredClone(ticket),commit};
}

// Signature extérieure de lecture historique. La version du contenu reste 2.
const {databaseURL}=require('./oc-point-command.cjs');
const archiveMessage=h=>Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,h]));
function fields({body,signature}){
 const {schema,cutId,sessionId,claims,purpose,id,orderKey,conditions:{general,blocks},patch,lease,ack}=body;
 const actorUid=claims.uid,role=general['sv_chat_roles/'+actorUid].rol;
 check(role==='admin','fixture role');
 return {schema,cutId,sessionId,claims,actorUid,accessVersion:claims.svAccessVersion,role,
  permissionRevision:general['sv_permisos/'+role].indiceRevision,purpose,operationId:id,orderKey,patch,lease,ack,
  preconditions:{...general,sv_labor_guard:lease},searchBlocks:blocks,blockSignature:signature};
}
function seal(ticket,key){
 const raw=fields(ticket),frame={...raw,frameHash:digest(raw)};
 const backup={frame,databaseURL,guardBefore:null,signature:sign(null,archiveMessage(frame.frameHash),key).toString('base64')};
 check(bytes(backup)<=262144,'archive budget');
 return backup;
}
function unpack({backup,receipt},key){
 const {frame,signature}=backup,{frameHash,...raw}=frame;
 const {schema,cutId,sessionId,claims,purpose,operationId:id,orderKey,patch,lease,ack}=raw;
 check(schema===2&&backup.databaseURL===databaseURL&&backup.guardBefore===null&&bytes(backup)<=262144&&digest(raw)===frameHash&&
  verify(null,archiveMessage(frameHash),key,Buffer.from(signature,'base64')),'archive');
 const conditions={general:{...raw.preconditions,sv_labor_guard:null},blocks:raw.searchBlocks};
 const body={schema,cutId,sessionId,claims,purpose,id,orderKey,conditions,patch,lease,ack};
 const ticket={body,signature:raw.blockSignature};
 check(same(fields(ticket),raw)&&verify(null,message(body),key,Buffer.from(ticket.signature,'base64')),'binding');
 const old=expand(conditions);
 check(Object.keys(patch).every(p=>Object.hasOwn(old,p))&&same(receipt,patch['sv_labor_receipts/'+lease.opId]),'coverage');
 return {ticket,old};
}
module.exports={prepare,expand,unpack};
