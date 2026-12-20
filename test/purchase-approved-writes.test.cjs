'use strict';
const Policy=require('../js/core/purchase-action-policy.v1');
const test=require('node:test'),assert=require('node:assert/strict'),create=require('../js/core/purchase-approved-writes');
function fixture(){
 const f={sessionEnds:new Set(),listeners:new Map(),writes:[],descriptors:new Map(),session:{uid:'actor',role:'admin',permissions:{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}},permissionRevision:1,accessVersion:null,authorityRevision:1},http:0};
 const sdk={ref:(_db,path='')=>path,onValue:(path,fn)=>{f.listeners.set(path,fn);return()=>f.listeners.delete(path);},get:async(path)=>({val:()=>f.remote?.[path]??null}),update:async(_ref,patch)=>{f.writes.push(structuredClone(patch));if(f.failCommit&&f.writes.length===2)throw Error('lost ACK');}};
 f.api=create({sdk,db:{},subscribeSessionEnd:callback=>{f.sessionEnds.add(callback);return()=>f.sessionEnds.delete(callback);},session:()=>f.session,allowed:(actor,kind,input,original)=>Policy.allowed({role:actor.role,permissions:actor.permissions,kind,input,original}),descriptor:{get:u=>f.descriptors.get(u),set:(u,d)=>f.descriptors.set(u,structuredClone(d)),remove:u=>f.descriptors.delete(u)},makeId:()=> 'operation1',timeoutMs:50});
 f.emit=(path,value)=>f.listeners.get(path)?.({val:()=>value});f.approval=require('./helpers/purchase-approved-protocol-fixture.cjs')({operationId:'operation1',uid:'actor'}).approval;return f;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('request and approved commit use SDK only, wait for exact receipt and clean listeners',async()=>{
 const f=fixture(),promise=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();assert.equal(f.writes.length,2);assert.equal(f.descriptors.size,1);f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await tick();f.emit('sv_purchase_pending/operation1',null);await promise;assert.equal(f.listeners.size,0);assert.equal(f.descriptors.size,0);
});
test('lost commit ACK retains operation and retry only listens, never sends another source update',async()=>{
 const f=fixture();f.failCommit=true;
 const first=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await assert.rejects(first,{code:'SV_PURCHASE_APPROVAL_PENDING'});assert.equal(f.writes.length,2);
 const second=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await tick();f.emit('sv_purchase_pending/operation1',null);await second;assert.equal(f.writes.length,2);
});
test('different action cannot replace an unresolved operation, session switch sends no commit',async()=>{
 const f=fixture(),first=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.session={uid:'other',authorityRevision:1};f.emit('sv_purchase_approvals/operation1',f.approval);await assert.rejects(first,{code:'SV_PURCHASE_SESSION'});assert.equal(f.writes.length,1);
 f.session={uid:'actor',role:'admin',permissions:{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}},permissionRevision:1,accessVersion:null,authorityRevision:1};await assert.rejects(()=>f.api.execute({kind:'receipt',input:{orderKey:'different'}}),{code:'SV_PURCHASE_UNRESOLVED'});
});

test('committed receipt keeps descriptor until projection and rejects unauthenticated terminal approval',async()=>{
 const f=fixture(),promise=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await tick();assert.equal(f.descriptors.get('actor').phase,'projecting');f.emit('sv_purchase_pending/operation1',true);assert.equal(f.descriptors.size,1);f.emit('sv_purchase_pending/operation1',null);await promise;
 const g=fixture(),rejected=g.api.execute({kind:'receipt',input:{}});await tick();g.emit('sv_purchase_approvals/operation1',{schema:1,operationId:'operation1',actorUid:'foreign',status:'rejected'});await assert.rejects(rejected,{code:'SV_PURCHASE_APPROVAL_INVALID'});assert.equal(g.descriptors.size,1);
});
test('explicit resolution uses a separate technical request and only authoritative negative receipt permits another purchase',async()=>{
 const f=fixture();f.remote={'sv_purchase_requests/original1':{schema:1,role:'admin',actorUid:'actor',permissionRevision:1,operationId:'original1',kind:'receipt',input:{orderKey:'order'}}};f.descriptors.set('actor',{operationId:'original1',kind:'receipt',input:{orderKey:'order'},phase:'committing'});const promise=f.api.resolvePending();await tick();assert.equal(f.writes[0]['sv_purchase_requests/operation1'].kind,'resolve');assert.equal(f.writes[0]['sv_purchase_requests/operation1'].input.targetOperationId,'original1');f.emit('sv_purchase_approvals/operation1',{schema:1,role:'admin',permissionRevision:1,operationId:'operation1',actorUid:'actor',status:'resolved',targetOperationId:'original1',committed:false});await tick();f.emit('sv_purchase_receipts/original1',{schema:1,approvalId:'original1',operationId:'original1',actorUid:'actor',committed:false,rejected:true});assert.deepEqual(await promise,{pending:false,committed:false});assert.equal(f.descriptors.size,0);assert.equal(f.writes.length,1);
});

test('session retirement stops point listeners immediately and preserves the unresolved operation',async()=>{const f=fixture(),pending=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();assert.equal(f.writes.length,1);assert.equal(f.listeners.size,1);f.session.authorityRevision=2;for(const stop of [...f.sessionEnds])stop();await assert.rejects(pending,{code:'SV_PURCHASE_SESSION'});assert.equal(f.listeners.size,0);assert.equal(f.sessionEnds.size,0);assert.equal(f.descriptors.get('actor').operationId,'operation1');f.emit('sv_purchase_approvals/operation1',f.approval);await tick();assert.equal(f.writes.length,1);});

test('session retirement after source commit retains receipt recovery and sends no repeated business write',async()=>{const f=fixture(),pending=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();assert.equal(f.writes.length,2);f.session.authorityRevision=2;for(const stop of [...f.sessionEnds])stop();await assert.rejects(pending,{code:'SV_PURCHASE_SESSION'});assert.equal(f.listeners.size,0);assert.equal(f.sessionEnds.size,0);assert.equal(f.descriptors.get('actor').phase,'committing');const resumed=f.api.execute({kind:'receipt',input:{orderKey:'order'}});await tick();f.emit('sv_purchase_approvals/operation1',f.approval);await tick();f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});await tick();f.emit('sv_purchase_pending/operation1',null);await resumed;assert.equal(f.writes.length,2);assert.equal(f.descriptors.size,0);assert.equal(f.sessionEnds.size,0);});

for(const [client,issuer]of [[null,'demo-pagos123'],['demo-pagos123',null],['demo-pagos123','demo-otra1234']]){
 test('no envía un lote cruzado '+client+' / '+issuer,async()=>{
  const f=fixture();
  if(client)f.session.paymentHistorySession=client;
  if(issuer)f.approval.paymentHistorySession=issuer;
  const pending=f.api.execute({kind:'receipt',input:{orderKey:'order'}});
  await tick();f.emit('sv_purchase_approvals/operation1',f.approval);
  await assert.rejects(pending,{code:'SV_PURCHASE_APPROVAL_INVALID'});
  assert.equal(f.writes.length,1);
  assert.equal(f.writes[0]['sv_purchase_requests/operation1'].paymentHistorySession,client??undefined);
  assert.equal(f.descriptors.get('actor').operationId,'operation1');
  assert.equal(f.listeners.size,0);
 });
}
for(const stage of ['approval','receipt','projection'])test('OC · conserva el reemplazo durante '+stage,async()=>{
 const f=fixture(),job=f.api.execute({kind:'receipt',input:{orderKey:'order'}});
 const other={operationId:'otherOrder',kind:'receipt',input:{orderKey:'otra'},phase:'request'};
 await tick();
 if(stage==='approval')f.descriptors.set('actor',other);
 f.emit('sv_purchase_approvals/operation1',f.approval);
 if(stage!=='approval'){
  await tick();
  if(stage==='receipt')f.descriptors.set('actor',other);
  f.emit('sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',committed:true});
  if(stage==='projection'){
   await tick();f.descriptors.set('actor',other);f.emit('sv_purchase_pending/operation1',null);
  }
 }
 await assert.rejects(job,{code:'SV_PURCHASE_UNRESOLVED'});
 assert.deepEqual(f.descriptors.get('actor'),other);
 assert.equal(f.writes.length,stage==='approval'?1:2);
 assert.equal(f.listeners.size,0);
});
