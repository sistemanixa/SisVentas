'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),observe=require('./helpers/purchase-retired-replay-oracle.cjs');
function fixture(){
 const target={records:[{old:true}]},jobs=[];let state=0,inspections=0,writes=0;
 class Observer{observe(t){this.target=t;}takeRecords(){return this.target.records.splice(0);}disconnect(){}}
 class PromiseFixture{then(fn){jobs.push(fn);return this;}catch(fn){return this.then(fn);}finally(fn){return this.then(fn);}}
 const schedule=fn=>{jobs.push(fn);return 1;},root={MutationObserver:Observer,Promise:PromiseFixture,setTimeout:schedule,setInterval:schedule,requestAnimationFrame:schedule,requestIdleCallback:schedule,queueMicrotask:schedule};
 const run=replay=>observe(root,{target,replay,readState:()=>state,readInspections:()=>inspections,readWrites:()=>writes});
 return {root,jobs,target,run,mutate:()=>target.records.push({type:'attributes'}),changeState:()=>state++,inspect:()=>inspections++,write:()=>writes++};
}
const clean=r=>r.inspections===0&&r.mutations===0&&Object.values(r.scheduled).every(n=>n===0)&&r.sameState&&r.writes===0&&r.error===null;
test('drains preexisting records, forwards no-op replay and restores every instrumented method',()=>{
 const f=fixture(),timeout=f.root.setTimeout,then=f.root.Promise.prototype.then;const result=f.run(()=>{});
 assert.equal(clean(result),true);assert.equal(f.root.setTimeout,timeout);assert.equal(f.root.Promise.prototype.then,then);
});
test('rejects DOM mutation without inspecting a snapshot',()=>{const f=fixture(),r=f.run(f.mutate);assert.equal(r.inspections,0);assert.equal(r.mutations,1);assert.equal(clean(r),false);});
test('rejects mutate-then-restore DOM records even if final HTML would match',()=>{const f=fixture(),r=f.run(()=>{f.mutate();f.mutate();});assert.equal(r.mutations,2);assert.equal(clean(r),false);});
for(const name of ['setTimeout','setInterval','requestAnimationFrame','requestIdleCallback','queueMicrotask'])test('rejects deferred '+name+' mutation without snapshot read',()=>{
 const f=fixture(),original=f.root[name],r=f.run(()=>{f.root[name](f.mutate);});
 assert.equal(r.inspections,0);assert.equal(r.mutations,0);assert.equal(r.scheduled[name],1);assert.equal(clean(r),false);assert.equal(f.root[name],original);
 f.jobs[0]();assert.equal(f.target.records.length,1,'forwarded callback really could mutate later');
});
for(const method of ['then','catch','finally'])test('rejects Promise.'+method+' continuation',()=>{
 const f=fixture(),r=f.run(()=>{new f.root.Promise()[method](f.mutate);});assert.ok(r.scheduled['Promise.'+method]>0);assert.equal(clean(r),false);
});
test('rejects async callback return even without explicit then in the callback',()=>{const f=fixture(),r=f.run(()=>[new f.root.Promise()]);assert.equal(r.scheduled.asyncResult,1);assert.equal(clean(r),false);});
for(const kind of ['inspect','changeState','write'])test('rejects '+kind+' effects independently of DOM',()=>{const f=fixture(),r=f.run(f[kind]);assert.equal(clean(r),false);});
test('restores schedulers on callback exception and retains any prior detected effects',()=>{const f=fixture(),original=f.root.setTimeout,r=f.run(()=>{f.mutate();throw Error('fixture failure');});assert.equal(r.mutations,1);assert.equal(r.error,'fixture failure');assert.equal(f.root.setTimeout,original);assert.equal(clean(r),false);});
test('native Promise.then scheduling is rejected before its later mutation and prototype is restored',async()=>{
 const f=fixture();f.root.Promise=Promise;const original=Promise.prototype.then;
 const r=f.run(()=>{Promise.resolve().then(f.mutate);});assert.equal(r.mutations,0);assert.equal(r.scheduled['Promise.then'],1);assert.equal(clean(r),false);assert.equal(Promise.prototype.then,original);
 await Promise.resolve();assert.equal(f.target.records.length,1);
});
test('native async return is rejected even when await uses internal Promise scheduling',async()=>{
 const f=fixture();f.root.Promise=Promise;
 const r=f.run(()=>(async()=>{await 0;f.mutate();})());assert.equal(r.scheduled.asyncResult,1);assert.equal(clean(r),false);
 await Promise.resolve();assert.equal(f.target.records.length,1);
});
