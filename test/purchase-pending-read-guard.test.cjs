'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{create,HEAD,PENDING}=require('../cotizador/purchase-pending-read-guard');
function fixture(){const data={[HEAD]:null,[PENDING]:null},reads=[];return{data,reads,read:async path=>{reads.push(path);return structuredClone(data[path]);}};}
test('legacy and settled reads check only metadata before and after, never poll or write',async()=>{
 for(const head of [null,'operation_settled']){const f=fixture();f.data[HEAD]=head;const g=create(f);let calls=0;const result=await g.withRead(async()=>{calls++;return {verifiedPayload:17};});assert.deepEqual(result,{verifiedPayload:17});assert.equal(calls,1);assert.deepEqual(f.reads,[HEAD,PENDING,HEAD,HEAD,PENDING,HEAD]);await new Promise(r=>setImmediate(r));assert.equal(f.reads.length,6);}
});
test('pending blocks before discovery and never invokes the data loader',async()=>{
 const f=fixture();f.data[HEAD]='operation_pending';f.data[PENDING]={operation_pending:true};let calls=0;await assert.rejects(create(f).withRead(()=>{calls++;}),{code:'SV_PURCHASE_PENDING',statusCode:409});assert.equal(calls,0);assert.equal(f.reads.length,3);
});
test('pending created during a read discards its payload',async()=>{
 const f=fixture();await assert.rejects(create(f).withRead(()=>{f.data[HEAD]='operation_new';f.data[PENDING]={operation_new:true};return 'must not escape';}),{code:'SV_PURCHASE_PENDING'});
});
test('created and projected between reads is still detected by immutable head',async()=>{
 const f=fixture();f.data[HEAD]='operation_first';await assert.rejects(create(f).withRead(()=>{f.data[HEAD]='operation_second';return 'mixed snapshot';}),{code:'SV_PURCHASE_READ_CHANGED'});
});
test('head changing during metadata capture fails closed even with no remaining pending',async()=>{
 let n=0;const g=create({read:async path=>path===PENDING?null:++n===1?'operation_first':'operation_second'});await assert.rejects(g.begin(),{code:'SV_PURCHASE_READ_CHANGED'});
});
test('unknown shapes are not interpreted as an empty queue',async()=>{
 for(const value of [undefined,[],false,'private upstream value',{operation_pending:false},{bad:true},{operation_pending:{private:'value'}}]){const f=fixture();f.data[HEAD]='operation_pending';f.data[PENDING]=value;await assert.rejects(create(f).begin(),{code:'SV_PURCHASE_PENDING_REVIEW'});}
 const f=fixture();f.data[PENDING]={operation_pending:true};await assert.rejects(create(f).begin(),{code:'SV_PURCHASE_PENDING_REVIEW'});
 for(const head of [undefined,5,'short','../private']){const f=fixture();f.data[HEAD]=head;await assert.rejects(create(f).begin(),{code:'SV_PURCHASE_PENDING_REVIEW'});}
});
test('reader failures leak no upstream messages or payloads',async()=>{
 const g=create({read:async()=>{throw Error('PRIVATE token /sisventas/ventas/real');}});await assert.rejects(g.begin(),e=>{assert.equal(e.code,'SV_PURCHASE_PENDING_UNAVAILABLE');assert.equal(e.statusCode,503);assert.doesNotMatch(String(e)+JSON.stringify(e),/PRIVATE|token|sisventas/);return true;});
});
test('tickets are opaque, scoped to one instance and single use',async()=>{
 const f=fixture(),a=create(f),b=create(f),ticket=await a.begin();assert.equal(JSON.stringify(ticket),'{}');assert(Object.isFrozen(ticket));await assert.rejects(b.finish(ticket),{code:'SV_PURCHASE_READ_TICKET'});await a.finish(ticket);await assert.rejects(a.finish(ticket),{code:'SV_PURCHASE_READ_TICKET'});await assert.rejects(a.finish({}),{code:'SV_PURCHASE_READ_TICKET'});
});
test('a failed finish consumes the ticket and a loader failure is not retried',async()=>{
 const f=fixture(),g=create(f),ticket=await g.begin();f.data[HEAD]='operation_changed';await assert.rejects(g.finish(ticket),{code:'SV_PURCHASE_READ_CHANGED'});await assert.rejects(g.finish(ticket),{code:'SV_PURCHASE_READ_TICKET'});let calls=0;await assert.rejects(g.withRead(()=>{calls++;throw Error('loader failure');}),/loader failure/);assert.equal(calls,1);
});
test('protected writes check before discovery and register a fresh final barrier',async()=>{
 const f=fixture(),checks=[];let phase='working';const scope={get:f.read,assertActive(){assert.equal(phase,'working');},beforeCommit:fn=>checks.push(fn)};
 await create(f).protect(scope);assert.equal(checks.length,1);phase='committing';let live=0;await checks[0]({readFresh:f.read,assertActive:()=>live++});assert.equal(live,6);assert.equal(f.reads.length,6);await assert.rejects(checks[0]({readFresh:f.read,assertActive:()=>{}}),{code:'SV_PURCHASE_READ_TICKET'});
});
test('new pending or completed operation before commit prevents confirmation',async()=>{
 for(const pending of [null,{operation_later:true}]){const f=fixture(),checks=[],scope={get:f.read,assertActive(){},beforeCommit:fn=>checks.push(fn)};await create(f).protect(scope);f.data[HEAD]='operation_later';f.data[PENDING]=pending;await assert.rejects(checks[0]({readFresh:f.read,assertActive(){}}),{code:pending?'SV_PURCHASE_PENDING':'SV_PURCHASE_READ_CHANGED'});}
});
test('pending write refuses to register final work and malformed final contexts reject',async()=>{
 const f=fixture();f.data[HEAD]='operation_pending';f.data[PENDING]={operation_pending:true};let registered=0;await assert.rejects(create(f).protect({get:f.read,assertActive(){},beforeCommit(){registered++;}}),{code:'SV_PURCHASE_PENDING'});assert.equal(registered,0);
 f.data[PENDING]=null;const checks=[];await create(f).protect({get:f.read,assertActive(){},beforeCommit:fn=>checks.push(fn)});await assert.rejects(checks[0]({readFresh:f.read}),{code:'SV_PURCHASE_PENDING_REVIEW'});
});

function realGuardFixture(){
 const {createLaborGuard,child,parts,put}=require('../cotizador/labor-guard');let data={sv_labor_config:{schema:1,ready:true}};const calls={commits:0,aborts:0};
 const set=(path,value)=>{data=put(data,parts(path),value);};
 const store={read:async path=>child(data,parts(path)),acquire:async lease=>set('sv_labor_guard',lease),commit:async patch=>{calls.commits++;for(const[path,value]of Object.entries(patch))set(path,value);},abort:async()=>{calls.aborts++;set('sv_labor_guard',null);},exists:async path=>child(data,parts(path))!==null,query:async()=>({})};
 return {set,calls,store,guard:createLaborGuard({store,now:()=>1000,uuid:()=> 'fence_fixture_read_guard'}),actor:{uid:'fixture',mode:'server',opId:'operation_guard_fixture',operation:'fixture-read-barrier'}};
}
test('real Guard final phase accepts the barrier without a scope-closed false positive',async()=>{
 const f=realGuardFixture();const result=await f.guard.run(f.actor,async scope=>{await create(f.store).protect(scope);return {readOnlyCheck:true};});assert.equal(result.readOnlyCheck,true);assert.equal(f.calls.commits,1);assert.equal(f.calls.aborts,0);
});
test('real Guard aborts a changed purchase before commit, even if pending is already cleared',async()=>{
 const f=realGuardFixture();await assert.rejects(f.guard.run(f.actor,async scope=>{await create(f.store).protect(scope);f.set(HEAD,'operation_already_projected');return {mustNotCommit:true};}),{code:'SV_PURCHASE_READ_CHANGED'});assert.equal(f.calls.commits,0);assert.equal(f.calls.aborts,1);
});
