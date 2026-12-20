'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('../js/core/purchase-commercial');
const demo='demo-pagos123',id='original_123456',path='sisventas/ordenes/order';
function fixture({protocol=2,opt,browser,tag=demo,reject,resolve,onRead}={}){
 const store=new Map(),writes=[],reads=[],values=new Map();
 const app={options:{databaseURL:'https://purchase-fixture.invalid/'}};
 const user={uid:'actor',getIdTokenResult:async()=>({claims:{}})};
 const root={fbApp:app,fbDB:{app},fbAuth:{currentUser:user},currentUserUid:'actor',currentRole:'admin',
  PERMISOS_ROLES:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}}},
  crypto,sessionStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}};
 const config={ready:true,schema:protocol,approvalSchema:2,...(protocol===2?{paymentHistorySession:tag}:{})};
 values.set('sv_purchase_protocol/config',config);values.set(path,{estado:'borrador'});
 let api;
 if(browser){
  Object.assign(root,{paymentHistoryDemo:demo,SVPurchaseSourceSnapshot:require('../js/core/purchase-source-snapshot.v1'),
   SVPurchaseApprovedWritesFactory:require('../js/core/purchase-approved-writes'),SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1')});
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/purchase-commercial'),'utf8'),
   {window:root,URL,structuredClone});
  api=root.SVPurchaseCommercial;
 }else api=create(root,{paymentHistoryDemo:opt});
 api.install({ref:(_,p='')=>p,get:async p=>{reads.push(p);return {val:()=>structuredClone(values.get(p)??null)};},
  onValue(p,next){let active=true;queueMicrotask(()=>{if(active)onRead?.(p,store);if(active)next({val:()=>values.get(p)??null});});return()=>{active=false;};},
  async update(_,patch){
   writes.push(patch);
   const q=Object.values(patch)[0];
   if(q.kind==='resolve'){
    values.set('sv_purchase_approvals/'+q.operationId,{schema:1,role:q.role,permissionRevision:q.permissionRevision,accessVersion:q.accessVersion,operationId:q.operationId,actorUid:'actor',status:'resolved',targetOperationId:id,committed:resolve});
    values.set('sv_purchase_receipts/'+id,{schema:1,approvalId:id,operationId:id,actorUid:'actor',committed:resolve,rejected:!resolve});
   }else values.set('sv_purchase_approvals/'+q.operationId,{schema:1,operationId:q.operationId,actorUid:'actor',status:'rejected',...reject});
  }});
 return {api,store,writes,reads,config,seed(marker){
  values.set('sv_purchase_requests/'+id,{schema:1,operationId:id,actorUid:'actor',kind:'receipt',role:'admin',permissionRevision:1,input:{orderKey:'order'},...(marker?{paymentHistorySession:marker}:{})});
  store.set('sv:purchase:commercial:v2:'+encodeURIComponent('https://purchase-fixture.invalid')+':actor',
   JSON.stringify({operationId:id,kind:'receipt',phase:'committing',input:{orderKey:'order'},...(marker?{paymentHistorySession:marker}:{})}));
 }};
}
for(const opt of [undefined,'demo-different'])test('protocol alone cannot opt in '+opt,async()=>{
 const f=fixture({opt});
 await a.rejects(f.api.capture(path),{code:'SV_PURCHASE_NOT_READY'});
 a.deepEqual(f.reads,['sv_purchase_protocol/config']);a.equal(f.writes.length,0);
});
test('snapshot cannot cross protocol even with an internal opt-in',async()=>{
 const f=fixture({protocol:1,opt:demo}),snap=await f.api.capture(path);
 Object.assign(f.config,{schema:2,paymentHistorySession:demo});
 await a.rejects(f.api.execute('receipt',{orderKey:'order'},snap),{code:'SV_PURCHASE_SESSION'});
 a.equal(f.writes.length,0);
});
for(const crossed of [true,false])test('explicit foreign rejection preserves descriptor, historical rejection remains terminal '+crossed,async()=>{
 const f=fixture({protocol:1,reject:crossed?{paymentHistorySession:demo}:{}});
 const snap=await f.api.capture(path);
 await a.rejects(f.api.execute('receipt',{orderKey:'order'},snap),{code:crossed?'SV_PURCHASE_APPROVAL_INVALID':'SV_PURCHASE_APPROVAL_REJECTED'});
 a.equal(f.api.hasPending(),crossed);a.equal(f.writes.length,1);
});
for(const protocol of [1,2])for(const resolve of [true,false])test('old intent across cut, resolve only '+protocol+' '+resolve,async()=>{
 const f=fixture({protocol,resolve});f.seed(protocol===1?demo:null);
 const result=await f.api.resolveReceipt('order');
 a.equal(result.status,resolve?'committed':'rejected');
 a.equal(f.writes.length,1);
 const q=Object.values(f.writes[0])[0];
 a.equal(q.kind,'resolve');a.equal(q.input.targetOperationId,id);
 a.equal(f.api.hasPending(),false);
});
test('bootstrap can verify the historical receipt but cannot start a new business command',async()=>{
 const f=fixture({resolve:true});
 await a.rejects(f.api.verifyReceiptAccess(),{code:'SV_PURCHASE_NOT_READY'});
 f.seed(demo);
 await f.api.verifyReceiptAccess();
 await a.rejects(f.api.capture(path),{code:'SV_PURCHASE_NOT_READY'});
 a.equal(f.writes.length,0);
 a.equal((await f.api.resolvePending()).committed,true);
 a.equal(f.writes.length,1);
 a.equal(Object.values(f.writes[0])[0].kind,'resolve');
 await a.rejects(f.api.verifyReceiptAccess(),{code:'SV_PURCHASE_NOT_READY'});
});
test('opted-in client retains the historical untagged rejection contract',async()=>{
 const f=fixture({opt:demo}),snap=await f.api.capture(path);
 await a.rejects(f.api.execute('receipt',{orderKey:'order'},snap),{code:'SV_PURCHASE_APPROVAL_REJECTED'});
 a.equal(f.writes.length,1);
 a.equal(Object.values(f.writes[0])[0].paymentHistorySession,demo);
 a.equal(f.api.hasPending(),false);
});
test('browser ignores demo property on window, normal protocol with approval schema two remains available',async()=>{
 const f=fixture({browser:true});
 await a.rejects(f.api.capture(path),{code:'SV_PURCHASE_NOT_READY'});
 delete f.config.paymentHistorySession;
 f.config.schema=1;
 const snap=await f.api.capture(path);
 a.equal(snap.path,path);
 a.equal(f.writes.length,0);
});
for(const [label,change] of [
 ['session',pending=>pending.paymentHistorySession='demo-other123'],
 ['order',pending=>pending.input.orderKey='other'],
 ['phase',pending=>pending.phase='projecting']
])test('resolving across a cut preserves replacement with the same IDs but different '+label,async()=>{
 let replacement;
 const f=fixture({browser:true,protocol:1,resolve:true,onRead(p,store){
  if(!p.startsWith('sv_purchase_pending/'))return;
  const [key,value]=[...store][0],pending=JSON.parse(value);
  change(pending);replacement=JSON.stringify(pending);store.set(key,replacement);
 }});
 f.seed(demo);
 await a.rejects(f.api.resolveReceipt('order'),{code:'SV_PURCHASE_UNRESOLVED'});
 a.ok(replacement);
 a.deepEqual([...f.store.values()],[replacement]);
 a.equal(f.writes.length,1);
 a.equal(Object.values(f.writes[0])[0].kind,'resolve');
});
test('replaced marker under the same request ID survives an untagged rejection',async()=>{
 let replacement;
 const f=fixture({protocol:1,onRead(p,store){
  if(!p.startsWith('sv_purchase_approvals/'))return;
  const [key,value]=[...store][0];
  replacement=JSON.stringify({...JSON.parse(value),paymentHistorySession:demo});
  store.set(key,replacement);
 }});
 const snap=await f.api.capture(path);
 await a.rejects(f.api.execute('receipt',{orderKey:'order'},snap),{code:'SV_PURCHASE_UNRESOLVED'});
 a.ok(replacement);
 a.deepEqual([...f.store.values()],[replacement]);
 a.equal(f.writes.length,1);
});
