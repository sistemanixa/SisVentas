'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {run}=require('./f4-shared-manifests.cjs');
test('F4 · bajas compartidas con manifiestos y acuse perdido',async t=>{
 const env={FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0000'};
 for(const [k,v] of Object.entries(env)){
  const old=process.env[k];process.env[k]=v;
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
 let state=null,count=0;
 const request=async(url,init)=>{
  if(init.method==='PUT'){
   a.equal(init.headers.get('if-match'),String(count));
   state=JSON.parse(init.body,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)
    ?Object.fromEntries(Object.entries(x).sort(([l],[r])=>l<r?-1:l>r?1:0)):x);
   count++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:String(count)}});
 };
 const observer=require('./helpers/shared-rtdb-trace.cjs').trace(require('./helpers/shared-rtdb-lab.cjs').endpoint(),request);
 a.deepEqual(await run(observer.request),{revision:3,commits:2});
 a.equal(count,3);a.equal(observer.report().commits,2);
});
