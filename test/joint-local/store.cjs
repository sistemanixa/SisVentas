'use strict';
// Test-only storage for plans produced by the internal consumer.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const {get,set}=require('../helpers/purchase-order-receipt-persistence.fixture.cjs');
const {originSlots}=require('../../cotizador/purchase-receipt-internal-consumer-v4');
const {digest}=require('../../cotizador/labor-guard');
function conflict(){throw Object.assign(Error('Conflict'),{code:'SV_OC_RECEIPT_CONFLICT'});}
function open(file,seed){
 const db=new DatabaseSync(file);
 try{
 db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
 if(seed){
  db.exec('CREATE TABLE fixture(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);CREATE TABLE ack(id TEXT PRIMARY KEY, body TEXT NOT NULL);');
  db.prepare('INSERT INTO fixture VALUES(1,?)').run(JSON.stringify(seed));
 }
 const snapshot=()=>JSON.parse(db.prepare('SELECT body FROM fixture WHERE id=1').get().body);
 const find=id=>JSON.parse(db.prepare('SELECT body FROM ack WHERE id=?').get(id)?.body??'null');
 function resolve({operationId,actorUid,cutId,fingerprint}){
  const ack=find(operationId);
  return ack&&ack.actorUid===actorUid&&ack.cutId===cutId&&ack.fingerprint===fingerprint?ack:null;
 }
 function commit(request,clock=Date.now,hook=()=>{}){
  const {kind,operationId,orderKey,actorUid,cutId,preconditions,patch,fingerprint,startedAt,expiresAt}=request;
  if(request.schema!==1||!['receipt','annul'].includes(kind)||digest({kind,operationId,orderKey,actorUid,cutId,preconditions,patch})!==fingerprint)conflict();
  originSlots(request,orderKey,actorUid,kind==='annul');
  db.exec('BEGIN IMMEDIATE');
  try{
   const prior=find(operationId);
   if(prior){
    if(!resolve(request))conflict();
    db.exec('COMMIT');return prior;
   }
   const state=snapshot();
   for(const [path,old] of Object.entries(preconditions))if(!same(get(state,path),old))conflict();
   for(const [path,value] of Object.entries(patch))set(state,path,value);
   const ack={committed:true,operationId,actorUid,cutId,fingerprint};
   db.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(state));
   hook('before-ack');
   db.prepare('INSERT INTO ack VALUES(?,?)').run(operationId,JSON.stringify(ack));
   const at=clock();
   if(![startedAt,expiresAt,at].every(Number.isSafeInteger)||expiresAt-startedAt>5000||at<startedAt||at>=expiresAt)conflict();
   db.exec('COMMIT');return ack;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {commit,resolve,snapshot,readFresh:async path=>get(snapshot(),path),count:()=>db.prepare('SELECT count(*) AS n FROM ack').get().n,close:()=>db.close()};
 }catch(e){db.close();throw e;}
}
module.exports={open};
