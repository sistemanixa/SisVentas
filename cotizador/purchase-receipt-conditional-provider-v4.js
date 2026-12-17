'use strict';
// Internal only. No endpoint or automatic registration. The store must be the
// authoritative transaction domain for ALL source, projection and receipt rows.
const {isDeepStrictEqual:same}=require('node:util');
const Consumer=require('./purchase-receipt-internal-consumer-v4');
const Authority=require('./purchase-receipt-authority-v4');
const {digest}=require('./sale-financial-dependencies-model');
// Memoization never crosses a transaction boundary.
function once(view){
 const cache=new Map();
 return {...view,read(p){
  if(!cache.has(p)){
   const value=view.read(p);
   check(value!==undefined);
   cache.set(p,value);
  }
  return structuredClone(cache.get(p));
 }};
}
const marker='sisventas/config/stockFlow';
function check(ok){
 if(!ok)throw Object.assign(Error('Revisá la operación de compra.'),{code:'SV_OC_RECEIPT_CONFLICT',statusCode:409});
}
function create({store,authenticatedActor,current,databaseId,cutId,Adapter,Projection,Joint,beforeApply}){
 check(databaseId && databaseId===store.databaseId && cutId && typeof current==='function' && typeof authenticatedActor==='function');
 const atomic=fn=>store.atomic(tx=>fn(once(tx)));
 async function start(kind,orderKey,operationId){
  check(kind==='receipt'||kind==='annul');
  const actor=structuredClone(await authenticatedActor()),uid=actor?.uid;
  check(uid&&actor.claims?.uid===uid);
  function live(){check(current(actor)===true && databaseId===store.databaseId);}
  function scope(tx){
   live();
   const m=tx.read(marker);
   check(m?.schema===1&&m.ready===true&&m.cutId===cutId);
  }
  const view=once(store.snapshot());
  const readFresh=async path=>{live();return view.read(path);};
  try{
   scope(view);
   const auth=Authority.create({kind:kind==='annul'?'order-cancel-received':'receipt',readFresh,authenticatedActor});
   const {preconditions}=await auth.authorize({uid,orderKey,operationId});
   const identity={operationId,orderKey,actorUid:uid,kind,databaseId,cutId,accessVersion:actor.claims.svAccessVersion??null};
   function validate(tx){
    scope(tx);
    for(const [p,v] of Object.entries(preconditions))check(same(v,tx.read(p)));
   }
   function verify(tx,bind,ack=tx.one(operationId)){
    validate(tx);
    check(ack?.committed===true && Object.keys(identity).every(k=>ack[k]===identity[k]));
    check(!bind||bind===ack.bind);
    check(ack.targets.length>0 && ack.targets.length<=256);
    const values=new Map(ack.targets.map(p=>[p,tx.read(p)]));
    check(ack.after===digest([...values]));
    return {ack,values};
   }
   return {actor,identity,live,view,readFresh,validate,verify};
  }catch(e){view.close();throw e;}
 }
 async function send(kind,intent){
  const body=structuredClone(intent),{orderKey,operationId}=body;
  const {actor,identity,view,readFresh,live,validate,verify}=await start(kind,orderKey,operationId);
  try{
   const bind=digest({body,identity});
   if(view.one(operationId)){
    view.close();
    return atomic(tx=>{
     verify(tx,bind);
     return {status:'replay',operationId};
    });
   }
   const conditionalDriver={
    async commit(r){
     check(r.kind===kind&&r.actorUid===actor.uid&&r.orderKey===orderKey&&r.operationId===operationId&&r.cutId===cutId);
     const targets=Object.keys(r.patch).sort();
     const expected=new Map(Object.entries(r.preconditions));
     for(const p of targets)if(!expected.has(p))expected.set(p,await readFresh(p));
     view.close();
     if(beforeApply)await beforeApply({targets:[...targets],readPaths:Object.keys(r.preconditions)});
     live();
     return atomic(tx=>{
      const prior=tx.one(operationId);
      if(prior){
       const {ack}=verify(tx,bind,prior);
       check(ack.fingerprint===r.fingerprint);
       return ack;
      }
      validate(tx);
      for(const [p,v] of expected)check(v!==undefined&&same(tx.read(p),v));
      for(const p of targets)tx.write(p,r.patch[p]);
      const after=digest(targets.map(p=>[p,r.patch[p]]));
      const ack={...identity,bind,committed:true,targets,after,fingerprint:r.fingerprint};
      tx.insert(ack);
      const at=Date.now();
      live();
      check(at>=r.startedAt&&at<r.expiresAt&&r.expiresAt-r.startedAt<=5000);
      return ack;
     });
    },
    resolve(q){
     return atomic(tx=>{
      const {ack}=verify(tx,bind);
      check(q.fingerprint===ack.fingerprint);
      return ack;
     });
    }
   };
   const consumer=Consumer.create({Adapter,Projection,Joint,authenticatedActor:async()=>{live();return actor;},readFresh,conditionalDriver});
   return await (kind==='receipt'?consumer.confirm(body):consumer.annul(body));
  }finally{view.close();}
 }
 async function evidence(kind,orderKey,operationId){
  const {view,verify,live}=await start(kind,orderKey,operationId);
  try{
   const {ack,values}=verify(view);
   // The client cannot use this method as an arbitrary point reader.
   const allowed=p=>p===marker||p==='sisventas/ordenes/'+orderKey||
    p.startsWith('sisventas/inventario_operativo/')||p.startsWith('sv_purchase_receipt_origins/v1/');
   values.set(marker,view.read(marker));
   return Object.freeze({
    async readFresh(p){
     live();check(values.has(p)&&allowed(p));return structuredClone(values.get(p));
    },
    clear(remove){
     atomic(tx=>check(same(verify(tx,ack.bind).ack,ack)));
     live();return remove();
    }
   });
  }finally{view.close();}
 }
 return Object.freeze({send,evidence});
}
module.exports=Object.freeze({create});
