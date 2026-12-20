'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),{createRequire}=require('node:module'),{compileFunction}=require('node:vm');
const normalize=require('../cotizador/payment-membership-index').normalizeRtdb;

// Test-only composition. Match each exact serial reader loop once. No edits
// to the two other teams' fixtures, emitters, underlying transports or asserts.
function compose(name,serial,grouped){
 const filename=require.resolve('./helpers/'+name+'.cjs');
 const source=fs.readFileSync(filename,'utf8').replaceAll('\r','');
 a.equal(source.split(serial).length,2,'Review changed fixture '+name);
 const mod={exports:{}};
 compileFunction(source.replace(serial,grouped),['require','module'],{filename})(createRequire(filename),mod);
 return mod.exports;
}
function grouped(){
 const f2=compose('f2-chain',` for(const {operationId} of steps){
  const ack=await other(()=>lab.recover(operationId));
  a.ok(ack?.receipt&&ack.backup);
  a.deepEqual(await lab.recover(operationId),ack);
 }`,` const requested=steps.map(s=>s.operationId);
 const peer=await other(()=>lab.recoverMany(saved.revision,requested));
 const own=await lab.recoverMany(saved.revision,requested);
 a.equal(peer.length,steps.length);
 a.equal(own.length,steps.length);
 for(const [i,ack] of peer.entries()){
  a.ok(ack?.receipt&&ack.backup);
  a.deepEqual(own[i],ack);
 }`);
 const f8=compose('f8-clients-chain',
 ' for(const {operationId} of steps)a.ok((await other(()=>lab.recover(operationId)))?.receipt);',
 ` const rows=await other(()=>lab.recoverMany(end.revision,steps.map(s=>s.operationId)));
 a.equal(rows.length,steps.length);
 for(const row of rows)a.ok(row?.receipt);`);
 return (t,first,second,final=f8.final)=>f2.run(t,first,second,{setup:f8.setup,final});
}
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
 const results=[];
 for(const run of [require('./helpers/f8-clients-chain.cjs').run,grouped()]){
  const m=memory(t);
  const {steps,trace,revision}=await run(t,...m.ports);
  a.deepEqual(m.puts,[8,1]);
  a.deepEqual([revision,trace.seeds,trace.commits,trace.conflicts],[9,1,8,1]);
  a.equal(trace.reads,m.reads[0]+m.reads[1]);
  results.push({steps,trace,reads:m.reads});
 }
 const [before,after]=results;
 a.deepEqual(after.steps,before.steps);
 a.deepEqual(before.reads.map((n,i)=>n-after.reads[i]),[6,12]);
 a.ok(after.trace.responseBodyBytes<before.trace.responseBodyBytes);
 t.diagnostic(JSON.stringify({before:before.trace,after:after.trace,byPort:results.map(x=>x.reads)}));
});
test('F8 no reuse across revision, missing receipt or mutable arguments',async t=>{
 const m=memory(t);
 await grouped()(t,...m.ports,async ctx=>{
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
  const end=await require('./helpers/f8-clients-chain.cjs').final(ctx);
  await a.rejects(other(()=>lab.recoverMany(v,ids)),{reason:'version'});
  a.deepEqual(await lab.recoverMany(end.revision,ids),unchanged);
  return end;
 });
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
