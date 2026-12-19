'use strict';
const a=require('node:assert/strict');
for(const mode of ['full','partial','partial-stop'])require('node:test')(mode+' F2 one tree with two independent request ports and competing signed confirmations',async t=>{
 for(const [key,value] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const old=process.env[key];
  t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  process.env[key]=value;
 }
 let state=null,writes=0;
 const puts=[0,0];
 const connect=i=>async(url,init)=>{
  if(init.method==='PUT'){
   if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(writes)))return Response.json(null,{status:412});
   state=require('../cotizador/payment-membership-index').normalizeRtdb(JSON.parse(init.body));
   writes++;puts[i]++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:JSON.stringify(String(writes))}});
 };
 const {revision}=await require('./helpers/f2-chain.cjs').run(t,connect(0),connect(1),{partial:mode!=='full',stopInCustody:mode==='partial-stop'});
 const expected=mode==='partial-stop'?6:8;
 a.deepEqual(puts,[expected-1,1]);
 a.equal(writes,expected);
 a.equal(revision,expected);
});
