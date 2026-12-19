'use strict';
// Internal only. No endpoint or automatic registration. The store must be the
// authoritative transaction domain for ALL source, projection and receipt rows.
const {isDeepStrictEqual:same}=require('node:util');
const PaymentHistory=require('./sale-payment-history-invalidation');
const Consumer=require('./purchase-receipt-internal-consumer-v4');
const Authority=require('./purchase-receipt-authority-v4');
const {digest,image,ROOT:financialRoot}=require('./sale-financial-dependencies-model');
const historyState='sv_client_history/v1/state';
const indexProof=tx=>digest(['sv_client_history_config',historyState].map(p=>[p,tx.read(p)]));
// Derived destinations are calculated only inside the trusted server snapshot.
async function coordinate(r,expected,readFresh){
 const patch=structuredClone(r.patch);
 const sales=Object.keys(patch).filter(p=>p.startsWith('sisventas/ventas/'));
 if(!sales.length)return patch;
 check(sales.length===1&&/^sisventas\/ventas\/[^/]+$/.test(sales[0]));
 const path=sales[0],before=expected.get(path),after=patch[path];
 const rev=before?._svReadRevision??0;
 check(before&&Number.isSafeInteger(rev)&&rev>=0&&rev<Number.MAX_SAFE_INTEGER&&
  after?._svReadRevision===rev+1&&after._svReadOperation===r.operationId);
 const history=require('./client-history-projections'),finance=require('./sale-financial-dependencies-projections');
 const root=financialRoot;
 const raw=async p=>{
  if(!expected.has(p))expected.set(p,await readFresh(p));
  check(expected.get(p)!==undefined);
  return structuredClone(expected.get(p));
 };
 const get=async p=>history.overlay(p,await raw(p),patch);
 const cfg=await raw('sv_client_history_config'),coverage=await raw(root+'/coverage');
 const state=await raw(historyState);
 if(cfg===null&&coverage===null&&state===null){
  // Only a genuinely uninstalled pair may use the original local contract.
  check(await raw(root)===null&&await raw('sv_client_history/v1')===null);
  return patch;
 }
 check(cfg?.ready===true&&coverage?.unresolved===0&&state?.ready===true);
 // A matching digest alone cannot prove that the indexed references are intact.
 // raw memoizes both points for the projection and the final conditional write.
 const old=image(path,before),next=image(path,after);
 check(old&&next&&same({...old,sourceHash:next.sourceHash},next));
 check(same(await raw(root+'/records/'+digest(path)),old));
 check(same(await raw(root+'/sales/'+old.saleKey),{generation:coverage.generation,sourceHash:old.sourceHash}));
 for(const token of old.tokens){
  check(await raw(root+'/aliases/'+token+'/'+old.saleKey)===true);
  check(await raw(root+'/references/'+token+'/'+digest(path))===true);
 }
 // A cost change must not silently repair a stale sale or payment history.
 // Use the same point snapshot as the final OLD checks, without the new overlay.
 const prior={[path]:structuredClone(before)};
 await history.augment({patch:prior,raw,get:raw,enabled:true});
 // A state-only revision advance is not a change to the commercial rows.
 for(const key of Object.keys(prior))if(key!==path)
  check(key===historyState&&same(prior[key],{...state,revision:state.revision+1}));
 for(const [key,value] of expected){
  if(!key.startsWith('sv_client_history/v1/sources/')||!value?.row)continue;
  const {revision,generation}=value.row;
  check(generation===state.generation&&Number.isSafeInteger(revision)&&revision>0&&revision<=state.revision);
 }
 await finance.augment({patch,raw,get});
 check(patch[root+'/coverage']?.revision===coverage.revision+1);
 await history.augment({patch,raw,get,enabled:true});
 return patch;
}
// Memoization never crosses a transaction boundary.
function once(view){
 const cache=new Map();
 const scoped={...view};
 // A write can invalidate a cached parent or descendant as well as the leaf.
 if(typeof view.write==='function')scoped.write=(p,v)=>{cache.clear();return view.write(p,v);};
 return {...scoped,read(p){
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
function create({store,authenticatedActor,current,databaseId,cutId,Adapter,Projection,Joint,beforeApply,coordinatedSession}){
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
   const fence=new Map();
   if(coordinatedSession!==undefined){
    const capture=p=>{const v=view.read(p);fence.set(p,v);return v;};
    require('./purchase-coordinated-cut-v4').requireCut(capture,coordinatedSession);
    check(capture('sv_labor_guard')===null);
    require('./purchase-coordinated-cut-v4').requireFreeId(capture,operationId);
   }
   const auth=Authority.create({kind:kind==='annul'?'order-cancel-received':'receipt',readFresh,authenticatedActor});
   const {preconditions}=await auth.authorize({uid,orderKey,operationId});
   const identity={operationId,orderKey,actorUid:uid,kind,databaseId,cutId,...(coordinatedSession===undefined?{}:{coordinatedSession}),accessVersion:actor.claims.svAccessVersion??null};
   function validate(tx){
    scope(tx);
    for(const [p,v] of fence)check(same(v,tx.read(p)));
    for(const [p,v] of Object.entries(preconditions))check(same(v,tx.read(p)));
   }
   function verify(tx,bind,ack=tx.one(operationId)){
    validate(tx);
    check(ack?.committed===true && ack.coordinatedSession===coordinatedSession && Object.keys(identity).every(k=>ack[k]===identity[k]));
    check(!bind||bind===ack.bind);
    check(ack.targets.length>0 && ack.targets.length<=256);
    const values=new Map(ack.targets.map(p=>[p,tx.read(p)]));
    check(ack.after===digest([...values]));
    if(ack.retained){
     check(Array.isArray(ack.retained)&&ack.retained.length<=512);
     check(ack.retainedHash===digest(ack.retained.map(p=>[p,tx.read(p)])));
    }
    if(values.has(financialRoot+'/coverage'))check(ack.indexProof===indexProof(tx));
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
   const omitted=new Map();
   const conditionalDriver={
    async retainSearchOld(p,value){
     const old=await readFresh(p);
     if(old===undefined||!same(old,value))return false;
     omitted.set(p,old);
     return true;
    },
    async commit(r){
     check(r.kind===kind&&r.actorUid===actor.uid&&r.orderKey===orderKey&&r.operationId===operationId&&r.cutId===cutId);
     const expected=new Map(Object.entries(r.preconditions));
     const patch=await coordinate(r,expected,readFresh);
     // Only the server may retire a payment proof. This monotone write
     // never relies on a previous flag, even if a rebuild raced the sale.
     const invalidations=PaymentHistory.invalidate(patch);
     for(const p of Object.keys(invalidations)){
      check(!Object.hasOwn(patch,p)&&invalidations[p]===false);
      patch[p]=false;
     }
     const targets=Object.keys(patch).sort();
     check(targets.length<=256);
     for(const [p,old] of omitted){
      check(!Object.hasOwn(patch,p)&&(!expected.has(p)||same(expected.get(p),old)));
      expected.set(p,old);
     }
     for(const p of targets)if(!Object.hasOwn(invalidations,p)&&!expected.has(p))expected.set(p,await readFresh(p));
     view.close();
     if(beforeApply)await beforeApply({omitted:[...omitted.keys()],targets:[...targets],readPaths:Object.keys(r.preconditions)});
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
      for(const p of targets)tx.write(p,patch[p]);
      const after=digest(targets.map(p=>[p,patch[p]]));
      const ack={...identity,bind,committed:true,targets,after,fingerprint:r.fingerprint};
      if(targets.includes(financialRoot+'/coverage'))ack.indexProof=indexProof(tx);
      if(omitted.size){
       ack.retained=[...omitted.keys()];
       ack.retainedHash=digest([...omitted]);
      }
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
