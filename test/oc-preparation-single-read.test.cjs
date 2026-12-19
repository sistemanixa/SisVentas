'use strict';
const test=require('node:test'),a=require('node:assert/strict'),crypto=require('node:crypto');
const {issue,submit}=require('./helpers/oc-preparation-shared.cjs');
const {createLab}=require('./helpers/shared-rtdb-lab.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const session='demo-pagos123';
function host(t){
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const old=process.env[k];process.env[k]=v;
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
 const actor={uid:'u',svAccessVersion:1},current=()=>({...actor});
 const keys={},publicKeys={},preparationKeys={};
 for(const k of ['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete','prepare-sale','save-materials','confirm']){
  keys[k]=crypto.generateKeyPairSync('ed25519');
  (['prepare-sale','save-materials','confirm'].includes(k)?preparationKeys:publicKeys)[k]=keys[k].publicKey;
 }
 let tree=null,version=0,lose=false;
 const stats={gets:0,bytes:0,puts:0,conflicts:0};
 async function request(url,init){
  a.equal(new URL(url).hostname,'127.0.0.1');
  if(init.method==='PUT'){
   if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(version))){
    stats.conflicts++;return Response.json(null,{status:412});
   }
   stats.puts++;version++;
   tree=F.normalizeRtdb(JSON.parse(init.body));
   if(lose){lose=false;throw Error('ACK lost');}
  }else{
   stats.gets++;
   stats.bytes+=Buffer.byteLength(JSON.stringify(tree));
  }
  return Response.json(tree,{headers:{etag:JSON.stringify(String(version))}});
 }
 const lab=createLab({request,current,publicKeys,preparationKeys});
 return {lab,actor,stats,key:k=>keys[k].privateKey,lose(){lose=true;}};
}
function command(kind,data){
 const listKey='venta_s',input=kind==='prepare-sale'?{saleKey:'s'}:{listKey};
 if(kind==='save-materials')input.decisions=[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}];
 input.expectedHash=F.sourceDigest(kind==='prepare-sale'?data.sisventas.ventas.s:data.sisventas.listas_materiales[listKey]);
 return {operationId:'prep-demo-'+kind,kind,input};
}
test('F8 single-use snapshot, re-read after each successful CAS',async t=>{
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,session);
 for(const direct of [false,true]){
  const {lab,stats,key,actor}=host(t);
  let {data}=await lab.seed(initial);
  for(const kind of ['prepare-sale','save-materials','confirm']){
   const before={...stats},cmd=command(kind,data);
   const result=direct?await submit(lab,actor,cmd,key(kind)):await lab.prepare(await issue(lab,actor,cmd,key(kind)));
   const gets=stats.gets-before.gets;
   a.equal(gets,direct?2:3);a.equal(stats.puts-before.puts,1);
   t.diagnostic(JSON.stringify({kind,direct,gets,readBytes:stats.bytes-before.bytes}));
   data=result.data;
   account(data,100);
   a.deepEqual(data.sisventas.pagos,initial.sisventas.pagos);
   a.deepEqual(data.sv_labor_indexes.paymentRefs_v1,initial.sv_labor_indexes.paymentRefs_v1);
   a.equal(data.sv_sale_payment_history.v1.current.s.complete,false);
   a.ok((await lab.recover(cmd.operationId)).receipt.committed);
  }
  a.equal(data.sisventas.ventas.s.ordenesCompraIds.length,1);
  a.equal(data.sisventas.inventario_operativo.p0.enCompra,2);
 }
});
test('a competing issuer consumes the same ETag, stale frame never overwrites winner',async t=>{
 const {lab,stats,key,actor}=host(t);
 const {data}=await lab.seed(await require('./helpers/oc-preparation-seed.cjs')(t,100,session));
 const cmd=command('prepare-sale',data),other={...cmd,operationId:'concurrent-prep'};
 const intercept={databaseURL:lab.databaseURL,prepare:fn=>lab.prepare(async snapshot=>{
  const packet=await fn(snapshot);
  snapshot.data.sisventas.pagos.p.monto=0;
  await submit(lab,actor,other,key(other.kind));
  return packet;
 })};
 await a.rejects(submit(intercept,actor,cmd,key(cmd.kind)),/version/);
 a.equal(stats.conflicts,1);a.equal(stats.puts,2);
 a.equal(await lab.recover(cmd.operationId),null);
 a.ok((await lab.recover(other.operationId)).receipt.committed);
 account((await lab.read()).data,100);
});
test('late session change, lost response and recovery without another PUT',async t=>{
 const {lab,stats,key,actor,lose}=host(t);
 const {data}=await lab.seed(await require('./helpers/oc-preparation-seed.cjs')(t,242,session));
 const cmd=command('prepare-sale',data);
 const intercept={databaseURL:lab.databaseURL,prepare:fn=>lab.prepare(async snapshot=>{
  const packet=await fn(snapshot);
  actor.svAccessVersion++;return packet;
 })};
 await a.rejects(submit(intercept,actor,cmd,key(cmd.kind)),/session/);
 a.equal(stats.puts,1);actor.svAccessVersion--;
 lose();
 await a.rejects(submit(lab,actor,cmd,key(cmd.kind)),/ACK lost/);
 a.ok((await lab.recover(cmd.operationId)).receipt.committed);
 await a.rejects(submit(lab,actor,cmd,key(cmd.kind)));
 a.equal(stats.puts,2);
 account((await lab.read()).data,242);
});
