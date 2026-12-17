'use strict';
process.env.TZ='America/Argentina/Buenos_Aires';
const {test}=require('node:test'),a=require('node:assert/strict'),Reader=require('../cotizador/dashboard-budget-activity-reader-proposal');
const {budget,authFixture,request,traceDb}=require('./helpers/dashboard-budget-reader-fixture.cjs'),{activitySeed,memoryDb}=require('./helpers/dashboard-budget-activity-fixture.cjs');
function setup(uid='u',hook){
 const state=activitySeed({p:budget()}),auth=authFixture(uid),metrics={calls:0,bytes:0};
 state.sv_access_resets={[uid]:{version:1}};
 const raw=memoryDb(state);
 const wrap=ref=>new Proxy(ref,{get(o,k){
  if(k==='get')return async()=>{const s=await o.get();metrics.calls++;metrics.bytes+=Buffer.byteLength(JSON.stringify(s.val()));return s;};
  return (...args)=>wrap(o[k](...args));
 }});
 const trace=traceDb({ref:path=>wrap(raw.ref(path))},{onRead:r=>hook?.(r,state)});
 const api=Reader.createActivityReader({auth,db:trace.db,enabled:true,getAsOfDay:()=> '2026-11-04'});
 return {state,metrics,auth,reads:trace.reads,run:()=>api.read(request({url:Reader.ROUTE}))};
}
for(const uid of ['a','u'])test('Actividad y avisos comparten sólo apertura '+uid,async()=>{
 const f=setup(uid),dto=await f.run();a.equal(dto.recent.rows.length,1);a.equal(dto.uid,uid);
 console.log(uid,f.metrics,f.auth.calls.length,require('node:crypto').createHash('sha256').update(JSON.stringify(dto)).digest('hex'));
 a.equal(f.auth.calls.length,4);
 for(const key of ['/coverage','/scopeProof/','/stats/'])a.equal(f.reads.filter(r=>r.path.includes(key)).length,3);
});
test('Cambio durante aviso se rechaza y reintento obtiene datos frescos',async()=>{
 let old;const f=setup('u',({path},state)=>{if(path.includes('/noticeBadge/')&&!old){old=structuredClone(state.sv_dashboard_budget_proposal.v1.coverage);state.sv_dashboard_budget_proposal.v1.coverage.revision++;}});
 await a.rejects(f.run);a(old);f.state.sv_dashboard_budget_proposal.v1.coverage=old;a.equal((await f.run()).uid,'u');
});
