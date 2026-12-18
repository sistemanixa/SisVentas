'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createLab,endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const {run}=require('./helpers/f8-one-tree.cjs');
const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
const {setup,final}=require('./helpers/client-shared-tree.cjs');
const {digest}=require('../cotizador/labor-guard');
test('Una siembra, una revisión y seis operaciones firmadas en RTDB demo',async t=>{
 const observer=trace(endpoint());
 let consumer,v,lab,revoked=false,seeded=0;
 const steps=['receipt','delivery','undoDelivery','annul','clientAddress','clientDelete'];
 const ids=[];
 function open({current,publicKeys}){
  a.ok(!lab);
  lab=createLab({request:observer.request,publicKeys,current:()=>revoked?{...current(),svAccessVersion:2}:current()});
  consumer=require("./helpers/shared-tree-consumers.cjs").createObserver(lab,{includeInitial:true});
  v=require("./helpers/qa-rtdb-sequence.cjs").createVerifier({databaseId:lab.databaseURL});
  return {...lab,async seed(data){
   a.equal(++seeded,1);
   const result=await lab.seed(data);
   a.equal(result.revision,1);
   a.equal(await lab.recover('never-started'),null);
   const initial=await lab.read();
   v.observe({...initial,purpose:"baseline",databaseId:lab.databaseURL});
   await consumer.observe({...initial,purpose:"initial"});
   return result;
  },async commit(q){
   const {purpose,operationId,patch,preconditions}=q.init.demoFrame.frame;
   a.equal(purpose,steps[ids.length]);a.equal(q.revision,ids.length+1);
   const before=await lab.read();
   await a.rejects(lab.commit({...q,revision:q.revision-1}),{reason:'version'});
   await a.rejects(lab.commit({...q,init:{...q.init,demoFrame:null}}),{reason:'frame'});
   await a.rejects(lab.commit({...q,init:{...q.init,body:'{}'}}),{reason:'body'});
   revoked=true;
   try{await a.rejects(lab.commit(q),{reason:'session'})}finally{revoked=false}
   a.equal(digest(await lab.read()),digest(before));
   const out=await Promise.allSettled([lab.commit(q),lab.commit(q)]);
   const ok=out.filter(v=>v.status==='fulfilled'),fail=out.filter(v=>v.status==='rejected');
   if(!ok.length)throw fail[0].reason;
   a.equal(ok.length,1);a.equal(fail[0].reason.reason,'version');
   const result=await lab.read();
   a.equal(digest(result),digest(ok[0].value));a.equal(result.revision,before.revision+1);
   const ack=await lab.recover(operationId);
   a.equal(digest(ack.backup),digest(q.backup??before.data));
   a.equal(ack.receipt.actorUid,'u');
   await a.rejects(lab.commit({...q,revision:result.revision}),{reason:'duplicate'});
   ids.push(operationId);
   console.log(JSON.stringify({purpose,revision:result.revision,targets:Object.keys(patch).length,old:Object.keys(preconditions).length}));
   return result;
  }};
 }
 try{
  await run(t,{open,oc,setup,final,async observe(event){
   a.equal(v.observe({...event,databaseId:lab.databaseURL}),event.purpose);
   await consumer.observe(event);
   const snapshot=await lab.read();
   v.observe({...snapshot,kind:'retry',databaseId:lab.databaseURL,operationId:event.operationId});
  }});
  a.equal(seeded,1);a.equal(new Set(ids).size,6);
  for(const id of ids)a.ok(await lab.recover(id));
  a.equal((await lab.read()).revision,7);
  a.equal(consumer.finish().length,7);
  a.deepEqual(v.finish(),{commits:6,retries:6,rejections:0});
  const report=observer.report();console.log(JSON.stringify(report));
  a.equal(report.commits,6);a.equal(report.seeds,1);a.ok(report.conflicts>=1);
 }catch(error){console.error(error.stack.split('\n').slice(0,6).join('\n'));throw error}
});
