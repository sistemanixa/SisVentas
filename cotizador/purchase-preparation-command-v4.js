'use strict';
// Unmounted synthetic command. The trusted host supplies identity and a synchronous CAS store.
// No SDK capability is returned. Never derive the actor or session from command input.
const F=require('./sale-financial-dependencies-model'),G=require('./labor-guard');
const P=require('./purchase-commercial-projections'),H=require('./client-history-projections');
const Wire=require('./commercial-models/purchase-approved-wire.v1');
const equal=require('node:util').isDeepStrictEqual;
function check(ok){if(!ok)throw Object.assign(Error('Revisá la operación y la vigencia de sus fuentes.'),{code:'OC_REVIEW'});}
function group(p){
 const a=p.split('/');
 check(a.every(k=>k&&!['__proto__','prototype','constructor'].includes(k)));
 if(a[0]==='sisventas')return a.slice(0,a[1]==='compras_resumen'?4:3).join('/');
 return p;
}
async function execute({store,sessionId,current,command,beforeCommit,stamp=Date.now()}){
 check(Number.isSafeInteger(stamp)&&stamp>0&&stamp<=Date.now());
 const actor=structuredClone(current()),{operationId,kind,input}=structuredClone(command);
 check(typeof sessionId==='string'&&typeof actor?.cutId==='string'&&actor.cutId.length>0&&store.databaseId==='synthetic-A'&&/^demo-[-\w]{8,80}$/.test(sessionId)&&actor?.sessionId===sessionId);
 check(typeof operationId==='string'&&/^[-\w]{8,128}$/.test(operationId)&&['prepare-sale','save-materials','confirm'].includes(kind));
 const {uid,role,permissionRevision,svAccessVersion}=actor;
 check(Number.isSafeInteger(svAccessVersion)&&svAccessVersion>0);
 const request={schema:1,operationId,kind,input,role,permissionRevision,actorUid:uid,accessVersion:svAccessVersion,paymentHistorySession:sessionId};
 const binding=G.digest([store.databaseId,request]),snap=store.snapshot(),old=new Map();
 const matches=[];
 function point(view,path){
  if(path==='sv_purchase_pending'&&view.hasPending){
   check(view.hasPending()===false);
   return null;
  }
  return view.read(path);
 }
 function read(p){
  const root=group(p);
  if(!old.has(root))old.set(root,point(snap,root));
  return G.child(old.get(root),p===root?[]:p.slice(root.length+1).split('/'));
 }
 function commit(fn){
  return store.atomic(tx=>{
   check(equal(current(),actor));
   for(const [p,v] of old)check(equal(point(tx,p),v));
   for(const {field,value,keys} of matches)check(equal(tx.materialKeys(field,value),keys));
   return fn(tx);
  });
 }
 try{
  const authority=await require('./purchase-commercial-authority').readAuthority({read,request});
  require('./purchase-coordinated-cut-v4').requireCut(read,sessionId);
  const cut=read('sisventas/config/stockFlow');
  check(cut?.ready===true&&cut.cutId===actor.cutId);
  const prior=snap.one(operationId),receipt='sv_purchase_receipts/'+operationId;
  if(prior){
   check(prior.binding===binding&&prior.proof===G.digest(read(receipt))&&read(receipt)?.committed===true);
   return commit(tx=>{check(equal(tx.one(operationId),prior));return prior;});
  }
  check(read('sv_labor_guard')===null);
  require('./purchase-coordinated-cut-v4').requireFreeId(read,operationId);
  const B=require('./sale-payment-history-invalidation');
  function query(path,field,value){
   check(path==='sisventas/listas_materiales'&&['ventaId','ventaFbKey'].includes(field));
   if(snap.materialKeys){
    const keys=snap.materialKeys(field,value);
    matches.push({field,value,keys});
    return Object.fromEntries(keys.map(key=>[key,read(path+'/'+key)]));
   }
   return Object.fromEntries(Object.entries(read(path)||{}).filter(([,row])=>row[field]===value));
  }
  const plan=await require('./purchase-business-planner').plan({request,actor:uid,stamp,read,query,stockMode:'clean-v1'});
  for(const r of plan.records)if(r.path.startsWith('sisventas/listas_materiales/'))
   await require('./purchase-split-reference-guard').check({recordKey:r.path.split('/')[2],record:r.before,read});
  const {approval,privateSource}=await require('./purchase-approval-materializer').prepare({...plan,operationId,actorUid:uid,authority,read,stamp,approvalSchema:2,paymentHistorySession:sessionId});
  for(const c of Object.values(approval.preconditions))check(equal(read(c.path),c.present?c.value:null));
  for(const r of plan.records)if(r.path.startsWith('sisventas/ventas/')){
   const image=F.image(r.path,r.before);
   check(image);
   for(const root of [F.ROOT,require('./sale-delete-target-index').FINANCIAL_ROOT]){
    const coverage=F.validateCoverage(read(root+'/coverage'));
    check(coverage.unresolved===0);
    check(equal(read(root+'/records/'+F.digest(r.path)),image));
    check(equal(read(root+'/sales/'+image.saleKey),{generation:coverage.generation,sourceHash:image.sourceHash}));
    for(const token of image.tokens){
     check(read(root+'/aliases/'+token+'/'+image.saleKey)===true);
     check(read(root+'/references/'+token+'/'+F.digest(r.path))===true);
    }
   }
  }
  const wire=Wire.buildPatch(approval);
  wire['sv_purchase_changes/'+operationId].at=stamp;
  const stage={...wire,['sv_purchase_approvals/'+operationId]:approval,['sv_purchase_approval_sources/'+operationId]:privateSource};
  const after=p=>F.normalizeRtdb(H.overlay(p,read(p),stage));
  const projected=await P.prepare({operationId,read:after});
  check(!projected.alreadyProcessed);
  const sales=new Map(plan.records.filter(r=>r.path.startsWith('sisventas/ventas/')).map(r=>[r.path,after(r.path)]));
  await P.checkHistory({after:sales,patch:Object.fromEntries(sales),capture:read,raw:read,get:after});
  for(const [p,v] of Object.entries(B.invalidate(wire)))check(wire[p]===v);
  const writes=new Map();
  for(const [p,v] of Object.entries({...wire,...projected.patch})){
   if(p.startsWith('sv_purchase_approval_sources/')||p.startsWith('sv_purchase_pending/')||p==='sv_purchase_commercial_active')continue;
   const root=group(p);
   if(v===null&&read(p)===null)continue;
   if(!writes.has(root))writes.set(root,read(root));
   writes.set(root,H.overlay(root,writes.get(root),{[p]:v}));
  }
  const ack={operationId,binding,proof:G.digest(F.normalizeRtdb(wire[receipt])),kind,committed:true};
  await beforeCommit?.();
  return commit(tx=>{
   check(!tx.one(operationId)&&Date.now()<approval.expiresAt);
   for(const [p,v] of writes)tx.write(p,F.normalizeRtdb(v));
   tx.insert(ack);
   return ack;
  });
 }finally{snap.close();}
}
module.exports=Object.freeze({execute});
