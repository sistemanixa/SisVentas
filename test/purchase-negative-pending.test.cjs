'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Commercial=require('../js/core/purchase-commercial');
const filename=require.resolve('./helpers/purchase-receipt-interleave.cjs');
const fixture=fs.readFileSync(filename,'utf8').replace('return{execute:async','return{client,set,storage,execute:async');
const {create}=require('node:vm').compileFunction(fixture+'\nreturn module.exports;',['require','module','__dirname'])(require('node:module').createRequire(filename),{exports:{}},path.dirname(filename));
const active='sv_purchase_commercial_active',pending='sv_purchase_pending/';
async function negative(t,nativeProfile){
 const f=await create({aligned:true,nativeProfile});
 t.after(()=>f.close());
 const original=f.get('sisventas'),reads=[];
 function open({lost=false,read}={}){
  const api=Commercial.create(f.client);
  api.install({...f.sdk,async update(r,patch){
   assert.equal(Object.keys(patch).length,1);
   assert.match(Object.keys(patch)[0],/^sv_purchase_requests\//);
   await f.sdk.update(r,patch);
   if(lost)throw Error('lost response');
  },async get(r){
   assert.notEqual(r.path,active);assert.notEqual(r.path,'sv_purchase_pending');
   if(r.path.startsWith(pending)){
    reads.push(r.path);
    if(read)return read();
   }
   return f.sdk.get(r);
  }});
  return api;
 }
 const client=open({lost:true}),snapshot=await client.capture('sisventas/ordenes/o');
 const input={orderKey:'o',lines:[{index:0,quantity:1,unitCost:20,providerKey:'fixture'}]};
 await assert.rejects(client.execute('receipt',input,snapshot),{code:'SV_PURCHASE_REQUEST_UNCONFIRMED'});
 const key=[...f.storage.keys()][0],id=JSON.parse(f.storage.get(key)).operationId;
 const before=f.storage.get(key);
 await assert.rejects(open({lost:true}).resolvePending(),/lost response/);
 const journal=f.storage.get(key),resolution=JSON.parse(journal).resolutionId;
 const receipt=f.get('sv_purchase_receipts/'+id);
 assert.equal(receipt.committed,false);assert.equal(receipt.rejected,true);
 assert.equal(f.get('sv_purchase_approvals/'+resolution).targetOperationId,id);
 assert.equal(f.sdkWrites.length,2);assert.equal(reads.length,0);
 t.after(()=>assert.deepEqual(f.get('sisventas'),original));
 return {f,key,id,open,before,journal,reads,receipt};
}
for(const prior of [true,false])test('negative receipt keeps journal on own pending, prior resolve = '+prior,async t=>{
 const {f,key,id,open,before,journal,reads}=await negative(t);
 if(!prior)f.storage.set(key,before);
 f.set(pending+id,true);
 await assert.rejects(open().resolveReceipt('o'),{code:'SV_PURCHASE_APPROVAL_PENDING'});
 const saved=f.storage.get(key);
 if(prior)assert.equal(saved,journal);
 assert.equal(JSON.parse(saved).operationId,id);
 assert.ok(JSON.parse(saved).resolutionId);
 assert.deepEqual(reads,[pending+id]);
 assert.equal(f.sdkWrites.length,prior?2:3);
 // Remove only the synthetic conflict. Verify the same resolution after reopening.
 f.set(pending+id,null);
 assert.equal((await open().resolveReceipt('o')).status,'rejected');
 assert.equal(f.storage.size,0);assert.equal(f.sdkWrites.length,prior?2:3);
 assert.deepEqual(reads,[pending+id,pending+id]);
});
test('another active order does not block rejection of the original',async t=>{
 const {f,id,open,reads}=await negative(t),other='other-receipt-123';
 f.set(active,other);f.set(pending+other,true);
 assert.deepEqual(await open().resolvePending(),{pending:false,committed:false});
 assert.equal(f.get(active),other);assert.equal(f.get(pending+other),true);
 assert.equal(f.sdkWrites.length,2);assert.deepEqual(reads,[pending+id]);assert.equal(f.storage.size,0);
});
for(const mode of ['denied','missing-value','malformed','changed-session','changed-journal','other-receipt']){
 test('negative response preserves reference on '+mode,async t=>{
  const {f,key,id,open,journal,reads,receipt}=await negative(t);
  const next=JSON.stringify({...JSON.parse(journal),operationId:'new-operation-123'});
  if(mode==='other-receipt')f.set('sv_purchase_receipts/'+id,{...receipt,approvalId:'other-operation-123'});
  const client=open({read(){
   if(mode==='denied')throw Error('PERMISSION_DENIED');
   if(mode==='changed-session')f.client._svOperacionesSesionEpoch=1;
   if(mode==='changed-journal')f.storage.set(key,next);
   return {val:()=>mode==='missing-value'?undefined:mode==='malformed'?false:null};
  }});
  await assert.rejects(client.resolvePending());
  assert.equal(f.storage.get(key),mode==='changed-journal'?next:journal);
  assert.equal(f.sdkWrites.length,2);assert.deepEqual(reads,mode==='other-receipt'?[]:[pending+id]);
 });
}

test('administrativo can verify its own negative without reading the global active order',async t=>{
 const profile={indiceVersion:2,indiceRevision:3,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}};
 const {f,id,reads,open,journal,key}=await negative(t,profile);
 f.set(pending+id,true);
 await assert.rejects(open().resolvePending(),{code:'SV_PURCHASE_APPROVAL_PENDING'});
 assert.equal(f.storage.get(key),journal);
 f.set(pending+id,null);
 assert.deepEqual(await open().resolvePending(),{pending:false,committed:false});
 assert.equal(f.storage.size,0);assert.deepEqual(reads,[pending+id,pending+id]);assert.equal(f.sdkWrites.length,2);
});


async function interrupted(t){
 const f=await create({aligned:true});t.after(()=>f.close());
 const before=f.get('sisventas'),gets=[];
 let attempts=0;
 function open(client=f.client,read){
  const api=Commercial.create(client);
  api.install({...f.sdk,
   async update(r,patch){
    if(Object.keys(patch).some(k=>k.startsWith('sv_purchase_receipts/'))){
     attempts++;
     throw Object.assign(Error('blocked business update'),{code:'PERMISSION_DENIED'});
    }
    return f.sdk.update(r,patch);
   },
   async get(r){
    assert.notEqual(r.path,active);assert.notEqual(r.path,'sv_purchase_pending');
    if(r.path.startsWith(pending)){gets.push(r.path);if(read)return read();}
    return f.sdk.get(r);
   }
  });
  return api;
 }
 async function execute(api){
  const snapshot=await api.capture('sisventas/ordenes/o');
  return api.execute('receipt',{orderKey:'o',lines:[{index:0,quantity:1,unitCost:20,providerKey:'fixture'}]},snapshot);
 }
 await assert.rejects(execute(open()),{code:'SV_PURCHASE_APPROVAL_PENDING'});
 const [key,raw]=[...f.storage][0],d=JSON.parse(raw),id=d.operationId;
 assert.equal(d.phase,'committing');assert.equal(f.get('sv_purchase_receipts/'+id),null);
 // A second view of the same attempt resolves on the issuer. The first still has its initial journal.
 const tab=new Map(f.storage);
 const other=open({...f.client,sessionStorage:{getItem:k=>tab.get(k)??null,setItem:(k,v)=>tab.set(k,v),removeItem:k=>tab.delete(k)}});
 assert.deepEqual(await other.resolvePending(),{pending:false,committed:false});
 assert.equal(f.storage.get(key),raw);assert.equal(tab.size,0);
 const receipt=f.get('sv_purchase_receipts/'+id);
 assert.equal(receipt.approvalId,id);assert.equal(receipt.rejected,true);
 gets.length=0;
 t.after(()=>{
  assert.equal(attempts,1);assert.equal(f.sdkWrites.length,2);assert.deepEqual(f.get('sisventas'),before);
 });
 return {f,id,key,raw,receipt,gets,retry:read=>execute(open(f.client,read))};
}
test('execute preserves a negative with own pending and releases only on confirmed absence',async t=>{
 const {f,id,key,raw,gets,retry}=await interrupted(t);
 f.set(pending+id,true);
 await assert.rejects(retry(),{code:'SV_PURCHASE_APPROVAL_PENDING'});
 assert.equal(f.storage.get(key),raw);assert.deepEqual(gets,[pending+id]);
 f.set(pending+id,null);f.set(active,'another-order');f.set(pending+'another-order',true);
 await assert.rejects(retry(),{code:'SV_PURCHASE_NOT_COMMITTED'});
 assert.equal(f.storage.size,0);assert.deepEqual(gets,[pending+id,pending+id]);
 assert.equal(f.get(active),'another-order');assert.equal(f.get(pending+'another-order'),true);
});
for(const mode of ['denied','changed-session','changed-journal','wrong-approval','wrong-schema']){
 test('execute keeps journal on negative with '+mode,async t=>{
  const {f,id,key,raw,receipt,gets,retry}=await interrupted(t);
  const next=JSON.stringify({...JSON.parse(raw),operationId:'different-order'});
  const invalid=mode.startsWith('wrong-');
  if(invalid)f.set('sv_purchase_receipts/'+id,{...receipt,...(mode==='wrong-approval'?{approvalId:'different-order'}:{schema:2})});
  const codes={'wrong-approval':'SV_PURCHASE_RECEIPT_INVALID','wrong-schema':'SV_PURCHASE_RECEIPT_INVALID','changed-session':'SV_PURCHASE_SESSION','changed-journal':'SV_PURCHASE_UNRESOLVED',denied:'SV_PURCHASE_APPROVAL_PENDING'};
  await assert.rejects(retry(()=>{
   if(mode==='denied')throw Error('PERMISSION_DENIED');
   if(mode==='changed-session')f.client._svOperacionesSesionEpoch=1;
   if(mode==='changed-journal')f.storage.set(key,next);
   return {val:()=>null};
  }),{code:codes[mode]});
  assert.deepEqual(gets,invalid?[]:[pending+id]);
  assert.equal(f.storage.get(key),mode==='changed-journal'?next:raw);
 });
}

for(const quantity of [1,2])test('no new GET for '+(quantity===1?'successful receipt':'rejection before business'),async t=>{
 const f=await create({aligned:true});
 t.after(()=>f.close());
 const reads=[],api=Commercial.create(f.client);
 api.install({...f.sdk,get:ref=>{reads.push(ref.path);return f.sdk.get(ref);}});
 const snap=await api.capture('sisventas/ordenes/o');
 const result=api.execute('receipt',{orderKey:'o',lines:[{index:0,quantity,unitCost:20,providerKey:'fixture'}]},snap);
 if(quantity===1){
  await Promise.race([f.reached,result.then(()=>assert.fail('no business'))]);
  await f.project();assert.equal((await result).committed,true);
 }else await assert.rejects(result,{code:'SV_PURCHASE_APPROVAL_REJECTED'});
 assert.equal(f.storage.size,0);assert.equal(f.sdkWrites.length,quantity===1?2:1);
 assert.deepEqual(reads.filter(p=>p.startsWith('sv_purchase_pending')||p===active),[]);
});
