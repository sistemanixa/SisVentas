'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const normalize=require('../cotizador/payment-membership-index').normalizeRtdb;
const f2=require('./helpers/f2-chain.cjs'),f8=require('./helpers/f8-clients-chain.cjs');
function memory(t){
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const old=process.env[k];
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
  process.env[k]=v;
 }
 let state=null,revision=0;
 const puts=[0,0],reads=[0,0];
 const connect=i=>async(url,init)=>{
  if(init.method==='PUT'){
   if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(revision)))return Response.json(null,{status:412});
   state=normalize(JSON.parse(init.body));revision++;puts[i]++;
  }else{a.equal(init.method??'GET','GET');reads[i]++;}
  return Response.json(state,{headers:{etag:JSON.stringify(String(revision))}});
 };
 return {ports:[connect(0),connect(1)],puts,reads};
}
test('F8 same eight commits, two independent ports, revision-bound evidence',async t=>{
 const m=memory(t);
 const {steps,trace,revision}=await f8.run(t,...m.ports);
 a.deepEqual(m.puts,[8,1]);
 a.deepEqual([revision,trace.seeds,trace.commits,trace.conflicts],[9,1,8,1]);
 a.deepEqual(steps.map(x=>x.kind),['prepare-sale','save-materials','confirm','receipt','delivery','undoDelivery','annul']);
 a.equal(trace.reads,m.reads[0]+m.reads[1]);
 // Serial control at cb576b2c: [63,22]. Three batches of seven save 6+12 reads.
 a.deepEqual(m.reads,[57,10]);
 a.ok(trace.responseBodyBytes<49199896);
});
test('F8 partial receipt, automatic adjustment and independent group restore',async t=>{
 const m=memory(t);
 const {trace,revision}=await f8.run(t,...m.ports,{partial:true});
 a.deepEqual([revision,trace.seeds,trace.commits,trace.conflicts],[9,1,8,1]);
 a.deepEqual(m.puts,[8,1]);
 a.deepEqual(m.reads,[57,10]);
});
test('F8 no reuse across revision, missing receipt or mutable arguments',async t=>{
 const m=memory(t);
 await f2.run(t,...m.ports,{setup:f8.setup,final:async ctx=>{
  const {lab,steps,other,saved}=ctx;
  const ids=steps.map(s=>s.operationId),v=saved.revision;
  const unchanged=await Promise.all(ids.map(id=>lab.recover(id)));
  const input=[...ids],pending=other(()=>lab.recoverMany(v,input));
  input.reverse();
  const batch=await pending;
  a.deepEqual(batch,unchanged);
  batch[0].receipt.committed=false;
  await a.rejects(lab.recoverMany(v,[ids[0],ids[0]]),{reason:'ids'});
  await a.rejects(lab.recoverMany(v,[ids[0],'unknown']),{reason:'receipt'});
  const end=await f8.final(ctx);
  await a.rejects(other(()=>lab.recoverMany(v,ids)),{reason:'version'});
  a.deepEqual(await lab.recoverMany(end.revision,ids),unchanged);
  return end;
 }});
});
test('F8 actor change during a fresh read and between requests cannot reuse prior verification',async t=>{
 const m=memory(t);
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 const publicKeys=Object.fromEntries(['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete']
  .map(k=>[k,require('node:crypto').generateKeyPairSync('ed25519').publicKey]));
 const actor={uid:'u',svAccessVersion:1};
 let change=false;
 const lab=require('./helpers/shared-rtdb-lab.cjs').createLab({publicKeys,current:()=>({...actor}),request:async(...args)=>{
  const response=await m.ports[0](...args);
  if(change)actor.svAccessVersion++;
  return response;
 }});
 const seed=await lab.seed(initial);
 const read=()=>lab.recoverMany(seed.revision,['unissued']);
 await a.rejects(read(),{reason:'receipt'});
 const n=m.reads[0];
 change=true;
 await a.rejects(read(),{reason:'session'});
 a.equal(m.reads[0],n+1);
 change=false;
 actor.uid='other';actor.svAccessVersion=1;
 await a.rejects(read(),{reason:'session'});
 a.equal(m.reads[0],n+1);
 actor.uid='u';
 await a.rejects(read(),{reason:'receipt'});
 a.equal(m.reads[0],n+2);
 a.deepEqual(m.puts,[1,0]);
});
