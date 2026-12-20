'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Create=require('../js/core/purchase-commercial').create,approval=require('./helpers/purchase-approved-protocol-fixture.cjs');
const copy=v=>v==null?null:structuredClone(v),deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
function fixture(storage=new Map()){
 let sequence=0,tokenHook=null,getHook=null,updateHook=null;const reads=[],writes=[],listeners=[];
 const db=name=>{const app={options:{databaseURL:'https://'+name+'.fixture.invalid/'}};return{app,values:new Map([['sv_purchase_protocol/config',{schema:1,ready:true,approvalSchema:2}],['sisventas/ordenes/order',{estado:'borrador',items:[]}]])};};
 const a=db('a'),b=db('b'),user={uid:'actor',getIdTokenResult:async()=>{if(tokenHook)await tokenHook();return{claims:{}};}},root={fbDB:a,fbApp:a.app,fbAuth:{currentUser:user},currentUserUid:'actor',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1,indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}}},_svOperacionesSesionEpoch:1,crypto:{randomUUID:()=> 'database_fixture_'+String(++sequence).padStart(8,'0')},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)}};
 const sdk={ref:(db,path='')=>({db,path}),get:async ref=>{reads.push(ref);if(getHook)await getHook(ref);return{val:()=>copy(ref.db.values.get(ref.path)??null)};},onValue:(ref,next)=>{const entry={...ref,next,closed:false};listeners.push(entry);queueMicrotask(()=>{if(!entry.closed)next({val:()=>copy(ref.db.values.get(ref.path)??null)});});return()=>entry.closed=true;},update:async(ref,patch)=>{writes.push({db:ref.db,patch:copy(patch)});for(const [path,value]of Object.entries(patch))ref.db.values.set(path,copy(value));for(const [path,request]of Object.entries(patch)){if(path.startsWith('sv_purchase_requests/')){const id=request.operationId;if(request.kind==='resolve')ref.db.values.set('sv_purchase_approvals/'+id,{operationId:id,actorUid:'actor',status:'resolved',targetOperationId:request.input.targetOperationId,committed:true});else ref.db.values.set('sv_purchase_approvals/'+id,approval({operationId:id,uid:'actor'}).approval);}if(path.startsWith('sv_purchase_pending/'))ref.db.values.set(path,null);}if(updateHook)await updateHook(ref,patch);}};
 const install=()=>{const api=Create(root);api.install(sdk);return api;},api=install();const switchTo=database=>{root.fbDB=database;root.fbApp=database.app;};
 const key=database=>'sv:purchase:commercial:v2:'+encodeURIComponent(new URL(database.app.options.databaseURL).origin)+':actor';
 const seed=(database,id)=>{const record={operationId:id,kind:'receipt',input:{orderKey:'order',expectedHash:'a'.repeat(64)},phase:'projecting'};storage.set(key(database),JSON.stringify(record));database.values.set('sv_purchase_receipts/'+id,{operationId:id,actorUid:'actor',committed:true});return record;};
 return{root,a,b,api,sdk,storage,reads,writes,listeners,key,seed,install,switchTo,setTokenHook:f=>tokenHook=f,setGetHook:f=>getHook=f,setUpdateHook:f=>updateHook=f};
}
const session=error=>error.code==='SV_PURCHASE_SESSION';
test('real approved writer completes within its installed database',async()=>{const f=fixture(),snapshot=await f.api.capture('sisventas/ordenes/order');await f.api.execute('receipt',{orderKey:'order',lines:[]},snapshot);assert.equal(f.writes.length,2);assert(f.writes.every(x=>x.db===f.a));assert.equal(f.storage.size,0);});
test('same UID has two independent pending namespaces; resolving B preserves A byte for byte',async()=>{const f=fixture();f.seed(f.a,'pending_database_a');f.seed(f.b,'pending_database_b');const old=f.storage.get(f.key(f.a));assert.equal(f.api.hasPending(),true);f.switchTo(f.b);assert.equal(f.api.hasPending(),false);assert.equal(f.api.canResolvePending(),false);await assert.rejects(f.api.resolvePending(),session);assert.equal(f.writes.length,0);const b=f.install();assert.equal(b.hasPending(),true);assert.equal(b.canResolvePending(),true);assert.deepEqual(await b.resolvePending(),{pending:false,committed:true});assert.equal(f.storage.get(f.key(f.a)),old);assert.equal(f.storage.has(f.key(f.b)),false);assert(f.writes.every(x=>x.db===f.b));f.switchTo(f.a);assert.equal(f.api.hasPending(),true);assert.deepEqual(await f.api.resolvePending(),{pending:false,committed:true});assert.equal(f.storage.size,0);});
test('unscoped legacy descriptor is retained and never guessed into either database',async()=>{const f=fixture(),key='sv:purchase:commercial:actor',raw=JSON.stringify({operationId:'old_unscoped_123',kind:'receipt',input:{orderKey:'order'},phase:'projecting'});f.storage.set(key,raw);assert.equal(f.api.hasPending(),true);assert.equal(f.api.canResolvePending(),false);await assert.rejects(f.api.resolvePending(),e=>e.code==='SV_PURCHASE_PENDING_DATABASE_UNKNOWN');await assert.rejects(f.api.execute('manual-order',{}),e=>e.code==='SV_PURCHASE_PENDING_DATABASE_UNKNOWN');f.switchTo(f.b);const b=f.install();assert.equal(b.hasPending(),true);await assert.rejects(b.resolvePending(),e=>e.code==='SV_PURCHASE_PENDING_DATABASE_UNKNOWN');assert.equal(f.storage.get(key),raw);assert.equal(f.writes.length,0);});
test('database switch during token acquisition performs no protocol read or write',async()=>{const f=fixture(),hold=deferred();f.setTokenHook(()=>hold.promise);const pending=f.api.capture('sisventas/ordenes/order');f.switchTo(f.b);hold.resolve();await assert.rejects(pending,session);assert.equal(f.reads.length,0);assert.equal(f.writes.length,0);});
test('database switch while ready reads protocol rejects and never uses the new db',async()=>{const f=fixture(),entered=deferred(),hold=deferred();f.setGetHook(ref=>{if(ref.path==='sv_purchase_protocol/config'){entered.resolve();return hold.promise;}});const pending=f.api.capture('sisventas/ordenes/order');await entered.promise;f.switchTo(f.b);hold.resolve();await assert.rejects(pending,session);assert.equal(f.reads.length,1);assert.equal(f.reads[0].db,f.a);assert.equal(f.writes.length,0);});
test('database switch during source read does not certify an old snapshot for the new writer',async()=>{const f=fixture(),entered=deferred(),hold=deferred();f.setGetHook(ref=>{if(ref.path==='sisventas/ordenes/order'){entered.resolve();return hold.promise;}});const pending=f.api.capture('sisventas/ordenes/order');await entered.promise;f.switchTo(f.b);hold.resolve();await assert.rejects(pending,session);assert(f.reads.every(x=>x.db===f.a));assert.equal(f.writes.length,0);});
test('inflight old request retains its own pending when base changes; no cross-base cleanup or commit',async()=>{const f=fixture(),entered=deferred(),hold=deferred();f.setUpdateHook(()=>{entered.resolve();return hold.promise;});const pending=f.api.execute('manual-order',{});await entered.promise;const raw=f.storage.get(f.key(f.a));assert(raw);f.switchTo(f.b);hold.resolve();await assert.rejects(pending,session);assert.equal(f.writes.length,1);assert.equal(f.writes[0].db,f.a);assert.equal(f.storage.get(f.key(f.a)),raw);assert.equal(f.storage.has(f.key(f.b)),false);});
test('same DB object with changed databaseURL fails binding and keeps old pending',async()=>{const f=fixture();f.seed(f.a,'pending_url_123');const saved=[...f.storage];f.a.app.options.databaseURL='https://b.fixture.invalid/';assert.equal(f.api.hasPending(),false);await assert.rejects(f.api.capture('sisventas/ordenes/order'),session);assert.deepEqual([...f.storage],saved);assert.equal(f.reads.length,0);});
test('active watcher stops before delivering a callback from a retired database',async()=>{const f=fixture(),calls=[];f.api.watchActive(v=>calls.push(v));f.switchTo(f.b);await new Promise(setImmediate);assert.equal(calls.length,0);assert(f.listeners.every(v=>v.closed));});
test('storage replacement is also fenced; old descriptor is not removed',async()=>{const f=fixture();f.seed(f.a,'pending_storage_123');const before=[...f.storage];f.root.sessionStorage={getItem:()=>null,setItem(){throw Error('Must not write');},removeItem(){throw Error('Must not remove');}};await assert.rejects(f.api.resolvePending(),session);assert.deepEqual([...f.storage],before);assert.equal(f.writes.length,0);});
test('a snapshot captured in A cannot be supplied to a newly installed writer in B',async()=>{const f=fixture(),snapshot=await f.api.capture('sisventas/ordenes/order');f.switchTo(f.b);const b=f.install();await assert.rejects(b.execute('receipt',{orderKey:'order',lines:[]},snapshot),session);assert.equal(f.writes.length,0);});
test('a replacement DB handle for the same URL needs reinstall but can recover the same namespace',async()=>{const f=fixture();f.seed(f.a,'same_database_handle');const replacement={app:f.a.app,values:f.a.values};f.root.fbDB=replacement;assert.equal(f.api.hasPending(),false);await assert.rejects(f.api.resolvePending(),session);const next=f.install();assert.equal(next.hasPending(),true);assert.deepEqual(await next.resolvePending(),{pending:false,committed:true});assert.equal(f.storage.size,0);assert(f.writes.every(v=>v.db===replacement));});

test('blocked session storage leaves bootstrap usable and prevents purchase writes',async()=>{
 const f=fixture(), api=Create(f.root);
 Object.defineProperty(f.root,'sessionStorage',{get(){throw Error('Storage disabled');}});
 assert.equal(api.install(f.sdk),false);
 await assert.rejects(api.capture('sisventas/ordenes/order'),session);
 assert.equal(f.writes.length,0);
});
test('a missing intent on readback stops the first request',async()=>{
 const f=fixture(),snapshot=await f.api.capture('sisventas/ordenes/order');
 f.root.sessionStorage.setItem=()=>{};
 await assert.rejects(f.api.execute('receipt',{orderKey:'order',lines:[]},snapshot),session);
 assert.equal(f.writes.length,0);
});
for(const entry of ['resolvePending','resolveReceipt'])for(const step of ['token','get','ack'])test('F2 · '+entry+' conserva otro intento durante '+step,async()=>{
 const f=fixture();f.seed(f.a,'pending_first_123');
 const swap=()=>f.seed(f.a,'pending_other_456');
 if(step==='token')f.setTokenHook(swap);
 else if(step==='get')f.setGetHook(ref=>{if(ref.path.startsWith('sv_purchase_requests/'))swap();});
 else f.setUpdateHook(swap);
 await assert.rejects(f.api[entry]('order'),{code:'SV_PURCHASE_UNRESOLVED'});
 assert.equal(JSON.parse(f.storage.get(f.key(f.a))).operationId,'pending_other_456');
 assert.equal(f.writes.length,step==='ack'?1:0);
 for(const {patch} of f.writes){
  const [command]=Object.values(patch);
  assert.equal(command.kind,'resolve');assert.equal(command.input.targetOperationId,'pending_first_123');
 }
});
