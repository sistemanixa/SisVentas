'use strict';
const a=require('node:assert/strict');
require('node:test')('F8 coordinated single shared tree through annul',async t=>{
 for(const key of ['FIREBASE_DATABASE_EMULATOR_HOST','SV_JOINT_EXCLUSIVE']){
  const old=process.env[key];
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
 }
 process.env.FIREBASE_DATABASE_EMULATOR_HOST='127.0.0.1:9909';
 process.env.SV_JOINT_EXCLUSIVE='demo-joint-19480372-1245';
 let state=null,writes=0;
 const observer=require('./helpers/shared-rtdb-trace.cjs').trace(require('./helpers/shared-rtdb-lab.cjs').endpoint(),async(url,init)=>{
  if(init.method==='PUT'){
   a.equal(new Headers(init.headers).get('if-match'),JSON.stringify(String(writes)));
   state=require('../cotizador/payment-membership-index').normalizeRtdb(JSON.parse(init.body));
   writes++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:JSON.stringify(String(writes))}});
 });
 const {revision}=await require('./helpers/oc-preparation-flow.cjs').run(t,observer.request);
 const trace=observer.report();
 a.deepEqual([trace.seeds,trace.commits],[1,5]);
 a.equal(writes,6);
 a.equal(revision,6);
});
