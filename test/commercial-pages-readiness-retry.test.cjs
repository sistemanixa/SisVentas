'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Reader=require('../js/core/commercial-pages-reader.v1'),Model=require('../cotizador/commercial-pages-model'),Guard=require('../cotizador/labor-guard');
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
async function fixture(){
 const context={URL,window:{addEventListener(){}},document:{addEventListener(){}},requestAnimationFrame(){}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/data-readiness'),'utf8'),context);
 const actual=context.window.SVDataReadiness,handles=[],readiness={...actual,beginSource:(key,reference)=>{const source=actual.beginSource(key,reference),entry={key,reference,cancelled:0,ready:0,error:0};handles.push(entry);return{ready(){entry.ready++;source.ready();},error(){entry.error++;source.error();},cancel(){entry.cancelled++;source.cancel();}};}};
 const originals=Object.fromEntries(['a','b'].map(id=>[id,{id:'V-'+id,responsableUid:'u',clienteFbKey:'c',fecha:'2026-11-30',total:100,subtotal:100,items:[]}]));
 const built=await Model.build({sales:originals,payments:{},owner:()=> 'u',generation:'fiction-retry'});let data={sv_commercial_pages_config:{schema:1,ready:true,generation:'fiction-retry'}};for(const[p,v]of Object.entries(built.patch))data=Guard.put(data,p.split('/'),v);
 let auth={},db={},route='detalle',permissionRevision=1,canReadPayments=true,hook=async()=>{};const reads=[];
 const reader=Reader.create({capture:()=>({uid:'u',role:'admin',auth,db,route,permissionRevision,canReadPayments,hidden:false,viewing:false,online:true}),sdk:{ref:(_,path)=>path,get:async path=>{reads.push(path);await hook(path);return{val:()=>Guard.child(data,path.split('/'))};}},readiness,detailRead:async(kind,id)=>originals[id]});
 return{reader,actual,handles,reads,status:()=>actual.status(['ventas']),setHook:value=>{hook=value;},setAuth:value=>{auth=value;},setDB:value=>{db=value;},setRoute:value=>{route=value;},setPermission:value=>{permissionRevision=value;},setPaymentPermission:value=>{canReadPayments=value;}};
}
const record=id=>'sv_commercial_pages/v1/records/sales/'+id;
const unavailable=()=>Object.assign(Error('Fallo ficticio de lectura'),{code:'unavailable'});
test('the same real detail retry clears its previous readiness error after a verified successful response',async()=>{
 const f=await fixture();f.setHook(async path=>{if(path===record('a'))throw unavailable();});await assert.rejects(f.reader.detail('sales','a'),{code:'unavailable'});assert.deepEqual(Array.from(f.status().errors),['ventas']);
 f.setHook(async()=>{});const result=await f.reader.detail('sales','a');assert.equal(result.record.id,'V-a');assert.equal(f.status().ready,true);assert.deepEqual(Array.from(f.status().errors),[]);assert.equal(f.handles[0].cancelled,1);
});
test('success for another query does not hide an independent failed detail',async()=>{
 const f=await fixture();f.setHook(async path=>{if(path===record('a'))throw unavailable();});await assert.rejects(f.reader.detail('sales','a'));await f.reader.detail('sales','b');assert.deepEqual(Array.from(f.status().errors),['ventas']);assert.equal(f.handles[0].cancelled,0);
 f.setHook(async()=>{});await f.reader.detail('sales','a');assert.equal(f.status().ready,true);assert.deepEqual(Array.from(f.status().errors),[]);
});
test('retrying a detail does not clear failed totals or a different consumer',async()=>{
 const f=await fixture(),outside=f.actual.beginSource('ventas','independent-consumer');outside.error();
 f.setHook(async path=>{if(path===record('a')||path==='sv_commercial_pages/v1/totals/all')throw unavailable();});await assert.rejects(f.reader.totals());await assert.rejects(f.reader.detail('sales','a'));
 f.setHook(async()=>{});await f.reader.detail('sales','a');assert.deepEqual(Array.from(f.status().errors),['ventas']);await f.reader.totals();assert.deepEqual(Array.from(f.status().errors),['ventas']);outside.ready();assert.equal(f.status().ready,true);assert.deepEqual(Array.from(f.status().errors),[]);
});
test('a fresh readiness invalidation still receives the successful retry instead of a detached old handle',async()=>{
 const f=await fixture();f.setHook(async path=>{if(path===record('a'))throw unavailable();});await assert.rejects(f.reader.detail('sales','a'));f.actual.invalidate(['ventas']);f.setHook(async()=>{});await f.reader.detail('sales','a');assert.equal(f.status().ready,true);assert.deepEqual(Array.from(f.status().errors),[]);
});
test('reset cancels owned failed and verified handles and a new real read can recover',async()=>{
 const f=await fixture();f.setHook(async path=>{if(path===record('a'))throw unavailable();});await assert.rejects(f.reader.detail('sales','a'));await f.reader.detail('sales','b');f.reader.reset();assert.ok(f.handles.every(handle=>handle.cancelled===1));
 f.setHook(async()=>{});await f.reader.detail('sales','a');assert.equal(f.status().ready,true);assert.deepEqual(Array.from(f.status().errors),[]);
});
test('reset invalidates a pending response without allowing late success or failure to restore old readiness',async()=>{
 const f=await fixture(),hold=deferred(),entered=deferred();f.setHook(async path=>{if(path===record('a')){entered.resolve();await hold.promise;throw unavailable();}});const first=f.reader.detail('sales','a');await entered.promise;f.reader.reset();assert.ok(f.handles.every(handle=>handle.cancelled===1));hold.resolve();await assert.rejects(first,{name:'AbortError'});assert.deepEqual(Array.from(f.status().errors),[]);
 f.setHook(async()=>{});await f.reader.detail('sales','a');assert.equal(f.status().ready,true);
});
for(const [label,change]of [['Auth',f=>f.setAuth({})],['database',f=>f.setDB({})],['route',f=>f.setRoute('dashboard')],['permission revision',f=>f.setPermission(2)],['payment permission',f=>f.setPaymentPermission(false)]])test('a different '+label+' does not retire another context error',async()=>{
 const f=await fixture();f.setHook(async path=>{if(path===record('a'))throw unavailable();});await assert.rejects(f.reader.detail('sales','a'));change(f);f.setHook(async()=>{});await f.reader.detail('sales','a');assert.deepEqual(Array.from(f.status().errors),['ventas']);assert.equal(f.handles[0].cancelled,0);f.reader.reset();await f.reader.detail('sales','a');assert.equal(f.status().ready,true);
});
test('same query concurrent reads deduplicate only inside the same Auth and database',async()=>{
 const f=await fixture(),hold=deferred(),entered=deferred();let visits=0;f.setHook(async path=>{if(path===record('a')&&++visits===1){entered.resolve();await hold.promise;}});
 const first=f.reader.detail('sales','a');await entered.promise;const same=f.reader.detail('sales','a');assert.equal(first,same);f.setAuth({});const second=f.reader.detail('sales','a');assert.notEqual(second,first);assert.equal((await second).record.id,'V-a');hold.resolve();await assert.rejects(first,{name:'AbortError'});assert.equal(visits,2);assert.deepEqual(Array.from(f.status().errors),[]);assert.equal(f.status().ready,true);
});
test('verified retry and reset perform no extra I/O in idle turns',async()=>{
 const f=await fixture();await f.reader.detail('sales','a');const count=f.reads.length;await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));assert.equal(f.reads.length,count);f.reader.reset();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.reads.length,count);
});
