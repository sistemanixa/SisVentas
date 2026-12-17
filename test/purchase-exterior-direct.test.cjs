'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{create}=require('../js/core/purchase-exterior-direct');
const Simulator=require('../js/core/purchase-simulator-dto.v1');
const Snapshot=require('../js/core/purchase-source-snapshot.v1');
function fixture(options={}){
 let subscribed;const reached=new Promise(resolve=>{subscribed=resolve;});
 const state=new Map([['sisventas/listas_materiales/list',{estado:'preparacion',origen:'venta',ventaFbKey:'sale'}],['sv_purchase_protocol/config',{schema:1,ready:true,exteriorDirectSchema:1}]]),storage=new Map(),listeners=new Map(),calls={updates:0,builds:0,reads:[],patches:[],inspections:0},user={uid:'admin',getIdTokenResult:async()=>({claims:{svAccessVersion:2}})};
 const root={fbDB:{app:{options:{databaseURL:'https://fixture-a.firebaseio.com'}}},fbAuth:{currentUser:user},currentUserUid:'admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:3}},_svOperacionesSesionEpoch:1,crypto:{randomUUID:()=> '12345678-1234-1234-1234-123456789abc'},document:new EventTarget(),CustomEvent,sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}};
 const snapshot=path=>({val(){calls.inspections++;return structuredClone(state.get(path)??null);}});
 const sdk={ref:(_db,path='')=>path,get:async path=>{calls.reads.push(path);if(options.onRead)await options.onRead(path,root);return snapshot(path);},onValue(path,callback){listeners.set(path,callback);subscribed();queueMicrotask(()=>{if(listeners.get(path)===callback)callback(snapshot(path));});return()=>{if(listeners.get(path)===callback)listeners.delete(path);};},async update(_ref,patch){calls.updates++;calls.patches.push(structuredClone(patch));if(options.deny)throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});if(options.dropBeforeCommit)throw Error('connection lost before commit');for(const[path,value]of Object.entries(patch)){const m=path.match(/^(sv_purchase_exterior_drafts\/[^/]+)\/(.+)$/);if(m){const doc=structuredClone(state.get(m[1])||{});let node=doc;const parts=m[2].split('/');for(const k of parts.slice(0,-1))node=node[k]??={};node[parts.at(-1)]=structuredClone(value);state.set(m[1],doc);}else state.set(path,structuredClone(value));}if(!options.hold)for(const path of state.keys())if(path.startsWith('sv_purchase_pending/'))state.set(path,null);if(options.loseAck)throw Error('lost acknowledgement');}};
 const plan={async build({kind,input,operationId,inputHash,actor}){calls.builds++;if(options.build)await options.build(root);return{patch:{['sv_purchase_changes/'+operationId]:{schema:kind==='exterior-close'?4:1,flow:'exterior-direct',kind,operationId,inputHash,actorUid:actor.uid,listKey:input.listKey,draft:{beforeRevision:input.expectedRevision,afterRevision:input.expectedRevision+1}},['sv_purchase_pending/'+operationId]:true}};}};
 const api=create(root,{plan,snapshot:Snapshot,simulator:Simulator,timeoutMs:options.timeoutMs??100});api.install(sdk);
 return{api,root,state,storage,calls,listeners,reached,project(){for(const[path,callback]of listeners)if(path.startsWith('sv_purchase_pending/')){state.set(path,null);callback(snapshot(path));}}};
}
const input={listKey:'list',snapshot:{version:6,complete:false,rows:[],parameters:{usd:1000}},expectedRevision:0};
for(const name of ['saveDraft','discardDraft','closeExteriorPurchase'])test(name+' performs one direct SDK commit without approval requests',async()=>{const f=fixture(),result=await f.api[name](input);assert.equal(result.committed,true);assert.equal(result.projected,true);assert.equal(f.calls.updates,1);assert.equal(f.storage.size,0);assert.equal(f.calls.reads.some(path=>/requests|approvals/.test(path)),false);assert.equal(f.listeners.size,0);});
test('lost ACK is recovered through same durable intent without another business update',async()=>{const f=fixture({loseAck:true}),result=await f.api.closeExteriorPurchase(input);assert.equal(result.committed,true);assert.equal(f.calls.updates,1);assert.equal(f.storage.size,0);});
test('projection timeout preserves operation and same-input retry never repeats update',async()=>{const f=fixture({hold:true,timeoutMs:15});await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_PENDING'});assert.equal(f.calls.updates,1);assert.equal(f.api.hasPending(),true);for(const path of f.state.keys())if(path.startsWith('sv_purchase_pending/'))f.state.set(path,null);const result=await f.api.closeExteriorPurchase(input);assert.equal(result.committed,true);assert.equal(f.calls.updates,1);assert.equal(f.calls.builds,1);});
test('different input cannot replace unresolved operation',async()=>{const f=fixture({hold:true,timeoutMs:15});await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_PENDING'});await assert.rejects(()=>f.api.closeExteriorPurchase({...input,snapshot:{...input.snapshot,parameters:{usd:2000}}}),{code:'SV_PURCHASE_UNRESOLVED'});assert.equal(f.calls.updates,1);});
test('double click is blocked while original projection remains held',async()=>{const f=fixture({hold:true,timeoutMs:500}),pending=f.api.closeExteriorPurchase(input);await f.reached;await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_BUSY'});f.project();await pending;assert.equal(f.calls.updates,1);});
test('role change before model completes produces zero updates',async()=>{const f=fixture({build:async root=>{root.currentRole='administrativo';}});await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_SESSION'});assert.equal(f.calls.updates,0);assert.equal(f.storage.size,0);});
test('retired read is rejected before snapshot inspection',async()=>{const f=fixture({onRead:async(_path,root)=>{root._svOperacionesSesionEpoch++;}});await assert.rejects(()=>f.api.saveDraft(input),{code:'SV_PURCHASE_SESSION'});assert.equal(f.calls.inspections,0);assert.equal(f.calls.updates,0);});
test('permission denial with confirmed absent intent clears only its local descriptor',async()=>{const f=fixture({deny:true});await assert.rejects(()=>f.api.discardDraft(input),{code:'PERMISSION_DENIED'});assert.equal(f.storage.size,0);assert.equal(f.calls.updates,1);});
test('feature absent is closed with zero model calls and zero updates',async()=>{const f=fixture();f.state.set('sv_purchase_protocol/config',{schema:1,ready:true});await assert.rejects(()=>f.api.saveDraft(input),{code:'SV_PURCHASE_NOT_READY'});assert.equal(f.calls.builds,0);assert.equal(f.calls.updates,0);});
test('recovery reads one intent, waits its projection and never sends a command',async()=>{const f=fixture({hold:true,timeoutMs:15});await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_PENDING'});for(const path of f.state.keys())if(path.startsWith('sv_purchase_pending/'))f.state.set(path,null);const result=await f.api.resolvePending();assert.equal(result.committed,true);assert.equal(f.calls.updates,1);assert.equal(f.storage.size,0);});
test('standalone draft save and discard leave every original and every index untouched',async()=>{const f=fixture();const source=structuredClone(f.state.get('sisventas/listas_materiales/list'));const saved=await f.api.saveDraft(input);assert.equal(saved.draftRevision,1);assert.equal(f.calls.builds,0);assert(f.calls.patches.flatMap(patch=>Object.keys(patch)).every(path=>path.startsWith('sv_purchase_exterior_drafts/')||path.startsWith('sv_purchase_exterior_draft_ops/')||path.startsWith('sv_purchase_exterior_draft_counters/')));assert.deepEqual(f.state.get('sisventas/listas_materiales/list'),source);await f.api.discardDraft({...input,expectedRevision:1});assert.deepEqual(f.state.get('sisventas/listas_materiales/list'),source);assert.equal(f.state.get('sv_purchase_exterior_drafts/list'),null);const counter=f.state.get('sv_purchase_exterior_draft_counters/list');assert.equal(counter.status,'discarded');assert.equal(counter.revision,2);assert.equal(counter.simulator,undefined);assert.equal(counter.documents,undefined);assert.equal(f.listeners.size,0);assert.equal(f.calls.reads.some(path=>/pending|graph|sale_delete|commercial_pages|client_accounts|approvals|requests/.test(path)),false);});
test('stale draft revision rejects before any second write',async()=>{const f=fixture();await f.api.saveDraft(input);await assert.rejects(()=>f.api.saveDraft({...input,snapshot:{...input.snapshot,parameters:{usd:2000}}}),{code:'SV_PURCHASE_EXTERIOR_REVIEW'});assert.equal(f.calls.updates,1);});
test('applied original cannot be disguised as a new draft',async()=>{const f=fixture();f.state.set('sisventas/listas_materiales/list',{estado:'preparacion',simuladorParaguay:{exteriorAppliedAt:123}});await assert.rejects(()=>f.api.discardDraft(input),{code:'SV_PURCHASE_EXTERIOR_REVIEW'});assert.equal(f.calls.updates,0);});
test('point watch retires before inspecting a stale role callback',async()=>{const f=fixture(),seen=[];const stop=f.api.watchDraft({listKey:'list'},value=>seen.push(value));await Promise.resolve();assert.equal(seen.length,1);const callback=f.listeners.get('sv_purchase_exterior_drafts/list'),before=f.calls.inspections;f.root.currentRole='administrativo';callback({val(){throw Error('stale data inspected');}});assert.equal(f.calls.inspections,before);assert.equal(seen.length,1);assert.equal(f.listeners.size,0);stop();});
test('read-only authorized role can capture a draft but cannot send writes',async()=>{const f=fixture();f.root.PERMISOS_ROLES.administrativo={indiceRevision:1};f.root.currentRole='administrativo';const value=await f.api.captureDraft({listKey:'list'});assert.deepEqual(value,{draft:null,counter:null,revision:0,discarded:false});await assert.rejects(()=>f.api.saveDraft(input),{code:'SV_PURCHASE_SESSION'});assert.equal(f.calls.updates,0);});
test('network loss before commit preserves the exact intent and neither verification nor the same action resends',async()=>{
 const options={dropBeforeCommit:true},f=fixture(options);await assert.rejects(f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 const [stored]=f.storage.values();assert.equal(Object.hasOwn(JSON.parse(stored),'patch'),false);options.dropBeforeCommit=false;
 await assert.rejects(f.api.resolvePending(),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 await assert.rejects(f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 assert.equal(f.calls.updates,1);assert.equal(f.calls.builds,1);assert.deepEqual([...f.storage.values()],[stored]);
});
test('storage failure prevents the first SDK update',async()=>{const f=fixture();f.root.sessionStorage.setItem=()=>{throw Error('quota exceeded');};await assert.rejects(()=>f.api.saveDraft(input));assert.equal(f.calls.updates,0);assert.equal(f.api.hasPending(),false);});
test('a durable header with another draft revision cannot announce success or cause another update',async()=>{let changed=false;const f=fixture({onRead:async path=>{if(!changed&&path.startsWith('sv_purchase_changes/')&&f.state.has(path)){f.state.get(path).draft.afterRevision++;changed=true;}}});await assert.rejects(()=>f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_RECEIPT_INVALID'});assert.equal(f.calls.updates,1);assert.equal(f.api.hasPending(),true);await assert.rejects(()=>f.api.resolvePending(),{code:'SV_PURCHASE_RECEIPT_INVALID'});assert.equal(f.calls.updates,1);});

test('discard does not act on a newer source when draft revision is unchanged',async()=>{
 const f=fixture(),key='sisventas/listas_materiales/list';
 f.state.set(key,{...f.state.get(key),_svReadRevision:6});
 await assert.rejects(f.api.discardDraft({...input,expectedSourceRevision:5}),/preparación cambió/);
 assert.equal(f.calls.updates,0);assert.equal(f.storage.size,0);
});

test('pending verification is isolated by base and UID and survives a database object recreation',async()=>{
 const f=fixture({dropBeforeCommit:true});
 await assert.rejects(f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 const saved=[...f.storage.entries()];
 assert.equal(saved.length,1);assert.match(saved[0][0],/fixture-a/);
 f.root.fbDB={app:{options:{databaseURL:'https://fixture-b.firebaseio.com'}}};
 let before=f.calls.reads.length;
 assert.equal(f.api.hasPending(),false);assert.deepEqual(await f.api.resolvePending(),{pending:false});
 assert.equal(f.calls.reads.length,before);assert.deepEqual([...f.storage.entries()],saved);
 f.root.fbDB={app:{options:{databaseURL:'https://fixture-a.firebaseio.com'}}};
 const owner=f.root.fbAuth.currentUser,other={...owner,uid:'other'};
 f.root.fbAuth.currentUser=other;f.root.currentUserUid=other.uid;
 assert.equal(f.api.hasPending(),false);assert.deepEqual(await f.api.resolvePending(),{pending:false});
 assert.equal(f.calls.reads.length,before);
 f.root.fbAuth.currentUser=owner;f.root.currentUserUid=owner.uid;
 assert.equal(f.api.hasPending(),true);
 await assert.rejects(f.api.resolvePending(),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 assert.equal(f.calls.reads.length,before+1);assert.equal(f.calls.updates,1);
 assert.deepEqual([...f.storage.entries()],saved);
});

test('legacy UID-only operation is retained byte for byte and prevents verification and submission',async()=>{
 const f=fixture(),key='sv:purchase:exterior-direct:admin',value='{"operationId":"exterior_legacy","patch":{"old":1}}';
 f.storage.set(key,value);
 assert.equal(f.api.hasPending(),true);
 await assert.rejects(f.api.resolvePending(),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});
 assert.equal(f.calls.reads.length,0);
 await assert.rejects(f.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});
 assert.equal(f.calls.updates,0);assert.equal(f.calls.builds,0);
 assert.deepEqual([...f.storage.entries()],[[key,value]]);
});

test('unknown database and unverifiable storage stop a new submission before writing',async()=>{
 const missing=fixture();missing.root.fbDB={};
 await assert.rejects(missing.api.closeExteriorPurchase(input),{code:'SV_PURCHASE_SESSION'});
 assert.equal(missing.calls.reads.length,0);assert.equal(missing.calls.updates,0);
 const bad=fixture();bad.root.sessionStorage.setItem=()=>{};
 await assert.rejects(bad.api.closeExteriorPurchase(input),/No se pudo conservar/);
 assert.equal(bad.calls.updates,0);
});

test('sin adicionales también se contrasta la revisión que se presentó al guardar',async()=>{
 const f=fixture();f.state.get('sisventas/listas_materiales/list')._svReadRevision=5;
 await assert.rejects(f.api.saveDraft({...input,expectedSourceRevision:4}),/preparación cambió/);
 assert.equal(f.calls.updates,0);assert.equal(f.storage.size,0);
});
test('un acuse anterior no limpia una intención nueva de otra instancia',async()=>{
 const f=fixture({onRead:path=>{
  if(!path.startsWith('sv_purchase_exterior_draft_ops/'))return;
  for(const [k,v]of f.storage)f.storage.set(k,JSON.stringify({...JSON.parse(v),operationId:'other'}));
 }});
 await assert.rejects(f.api.saveDraft(input),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 assert.equal(JSON.parse([...f.storage.values()][0]).operationId,'other');assert.equal(f.calls.updates,1);
});
test('otra intención reservada durante la lectura no se pisa ni se envía',async()=>{
 const f=fixture({onRead:path=>{
  if(!path.startsWith('sv_purchase_exterior_drafts/'))return;
  f.storage.set('sv:purchase:exterior-direct:v2:'+encodeURIComponent('https://fixture-a.firebaseio.com')+':admin',JSON.stringify({operationId:'other',kind:'exterior-draft-save',listKey:'list',expectedRevision:0,inputHash:'a'.repeat(64)}));
 }});
 await assert.rejects(f.api.saveDraft(input),{code:'SV_PURCHASE_EXTERIOR_UNCONFIRMED'});
 assert.equal(JSON.parse([...f.storage.values()][0]).operationId,'other');assert.equal(f.calls.updates,0);
});
