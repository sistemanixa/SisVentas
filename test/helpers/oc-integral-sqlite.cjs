'use strict';
// Private Node trial only. No URL, server, Firebase credentials or runtime installation.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const Consumer=require('../../cotizador/purchase-receipt-internal-consumer-v4');
const Authority=require('../../cotizador/purchase-receipt-authority-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const F=require('../../cotizador/sale-financial-dependencies-model');
const {base}=require('./oc-durable-client.cjs');
const marker='sisventas/config/stockFlow';
function requireMatch(v){
 if(!v)throw Object.assign(Error('Divergencia de la compra'),{code:'SV_OC_RECEIPT_CONFLICT'});
}
function open(file,seed){
 const db=new DatabaseSync(file);
 db.exec('PRAGMA synchronous=FULL');
 if(seed){
  db.exec('CREATE TABLE state(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);CREATE TABLE terminal(id TEXT PRIMARY KEY,body TEXT NOT NULL,hash TEXT NOT NULL)');
  db.prepare('INSERT INTO state VALUES(1,?)').run(JSON.stringify(seed));
 }
 const load=()=>JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body);
 function locked(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn(load());db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
 }
 const save=t=>db.prepare('UPDATE state SET body=? WHERE id=1').run(JSON.stringify(t));
 function one(id){
  const row=db.prepare('SELECT * FROM terminal WHERE id=?').get(id);
  if(!row)return null;
  const v=JSON.parse(row.body);
  requireMatch(v.operationId===id&&F.digest(v)===row.hash&&v.committed===true);
  return v;
 }
 function connect({identity,databaseId,cutId,current,beforeApply,cut}){
  const who=structuredClone(identity),uid=who.uid;
  const live=()=>requireMatch(current()&&same(identity,who)&&databaseId===base);
  const authenticatedActor=async()=>{live();return who;};
  function scope(t){
   live();const m=get(t,marker);
   requireMatch(m?.schema===1&&m.ready===true&&m.cutId===cutId);
  }
  async function authorize(t,kind,orderKey,operationId){
   scope(t);
   const auth=Authority.create({authenticatedActor,kind:kind==='annul'?'order-cancel-received':'receipt',readFresh:async p=>get(t,p)});
   await auth.authorize({uid,orderKey,operationId});
   live();
  }
  function matches(a,b){
   return a&&['actorUid','operationId','cutId','fingerprint'].every(k=>a[k]===b[k]);
  }
  async function send(kind,intent){
   const before=load(),body=structuredClone(intent);
   requireMatch(['receipt','annul'].includes(kind));
   await authorize(before,kind,body.orderKey,body.operationId);
   const bind=F.digest({body,uid,base,kind,cutId,version:who.claims.svAccessVersion});
   if(one(body.operationId)){
    return locked(t=>{
     scope(t);
     const saved=one(body.operationId);
     requireMatch(same(t,before)&&saved.bind===bind&&saved.after===F.digest(saved.targets.map(p=>get(t,p))));
     return {status:'replay',operationId:body.operationId};
    });
   }
   const readFresh=async p=>{live();return get(before,p);};
   const driver={
    async commit(r){
     if(beforeApply)await beforeApply(structuredClone(r));
     const ack=locked(t=>{
      scope(t);
      requireMatch(r.actorUid===uid&&r.cutId===cutId&&r.kind===kind&&r.operationId===body.operationId&&r.orderKey===body.orderKey);
      const prior=one(r.operationId);
      if(prior){requireMatch(same(t,before)&&prior.bind===bind&&matches(prior,r));return prior;}
      for(const [p,v]of Object.entries(r.preconditions))requireMatch(same(get(t,p),v));
      const targets=Object.keys(r.patch).sort();
      for(const p of targets)requireMatch(same(get(t,p),get(before,p)));
      for(const p of targets)set(t,p,r.patch[p]);
      const {operationId,orderKey,actorUid,fingerprint}=r;
      const result={operationId,orderKey,actorUid,cutId,fingerprint,base,kind,bind,committed:true,
       targets,after:F.digest(targets.map(p=>get(t,p)))};
      save(t);
      db.prepare('INSERT INTO terminal VALUES(?,?,?)').run(operationId,JSON.stringify(result),F.digest(result));
      scope(t);requireMatch(Date.now()<r.expiresAt);
      cut?.('before');
      return result;
     });
     cut?.('after');return ack;
    },
    resolve(q){live();const record=one(q.operationId);return matches(record,q)&&record.bind===bind?record:null;}
   };
   const c=Consumer.create({Adapter,Projection,Joint,authenticatedActor,readFresh,conditionalDriver:driver});
   return kind==='annul'?c.annul(body):c.confirm(body);
  }
  // Resolve against one snapshot. Recheck it immediately before clearing the local attempt.
  async function evidence(kind,orderKey,id){
   const t=load();await authorize(t,kind,orderKey,id);
   function verify(){
    scope(t);const ack=one(id);
    requireMatch(ack&&ack.base===base&&ack.kind===kind&&ack.orderKey===orderKey&&ack.actorUid===uid&&ack.cutId===cutId);
    requireMatch(ack.after===F.digest(ack.targets.map(p=>get(t,p))));
   }
   verify();
   const check=()=>{scope(t);requireMatch(same(t,load()));verify();};
   return {readFresh:async p=>{check();return get(t,p);},clear:fn=>locked(()=>{check();fn();})};
  }
  return {send,evidence};
 }
 return {load,connect,one,close:()=>db.close(),count:()=>db.prepare('SELECT COUNT(*) n FROM terminal').get().n,
  mutate:(p,v)=>locked(t=>{set(t,p,v);save(t);})};
}
module.exports={open,base};
