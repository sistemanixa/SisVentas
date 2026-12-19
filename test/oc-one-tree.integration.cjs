'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const {run}=require('./helpers/oc-preparation-flow.cjs');

test('OC en RTDB demo con una sola siembra, índices y revisión condicional',async t=>{
 const target=endpoint(),observer=trace(target);
 const steps=['prepare-sale','save-materials','confirm','receipt','annul'];
 const images=[];
 async function request(url,options){
  const response=await observer.request(url,options);
  if(options.method==='PUT'){
   assert.equal(response.status,200);
   const {revision,data,archive}=JSON.parse(options.body);
   assert.equal(revision,images.length+1);
   assert.equal(data.sv_client_history.v1.state.ready,true);
   assert.equal(data.sv_sale_financial_dependencies.v1.coverage.ready,true);
   assert.equal(data.sv_labor_indexes.paymentRefs_v1.coverage.ready,true);
   const entry=Object.values(archive||{}).find(x=>x.revision===revision);
   if(revision>1){
    assert.equal(entry.purpose,steps[revision-2]);
    assert.ok(entry.receipt&&entry.backup);
    assert.equal(data.sv_sale_payment_history.v1.current.s.complete,false);
   }
   images.push({revision,step:entry?.purpose||'seed',bytes:Buffer.byteLength(options.body)});
   // El segundo transporte presenta el mismo documento con ETag ya consumido.
   if(revision===4){
    const stale=await observer.request(url,options);
    assert.equal(stale.status,412);
    await stale.arrayBuffer();
   }
  }
  return response;
 }
 const result=await run(t,request);
 const report=observer.report();
 t.diagnostic(JSON.stringify({images,report}));
 assert.deepEqual(result.steps.map(x=>x.kind),steps);
 assert.equal(result.revision,6);
 assert.equal(report.seeds,1);
 assert.equal(report.commits,5);
 assert.equal(report.conflicts,1);
});
