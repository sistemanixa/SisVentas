'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {meter}=require('./helpers/point-store-meter.cjs');
const Group=require('./helpers/f4-point.cjs');
const {distinct}=require('./helpers/f2-index-distinct.cjs');
async function trial(t,opt){
 const costs=meter(),factory=opt?distinct(costs.storeFactory):costs.storeFactory;
 let db,opts,pos=0;
 const results={};
 function stage(name){
  const log=costs.report().slice(pos);pos+=log.length;
  const sum=k=>log.reduce((n,e)=>n+(e[k]||0),0);
  const rows=Object.fromEntries(db.prepare('SELECT domain,count(*) AS n FROM events GROUP BY domain').all().map(r=>[r.domain,r.n]));
  db.exec('DELETE FROM events');
  results[name]={reads:sum('reads'),writes:sum('writes'),bytes:sum('writeBytes'),acks:sum('receipts'),rows};
 }
 t.after(()=>db?.close());
 const x=await fixture(t,{setup,preparationFactory:factory,storeFactory:factory,async afterSeed({file,initial,current,sessionId}){
  opts={file,initial:structuredClone(initial),kind:'v4-fictional',storeFactory:factory,readOC:id=>x.readOC(id),
   session:()=>({uid:current().uid,authUid:current().uid,accessVersion:1,sessionId})};
  await Group.install(opts);
  pos=costs.report().length;
  db=new DatabaseSync(file);
  db.exec('CREATE TABLE events(domain TEXT)');
  for(const [verb,row] of [['INSERT','NEW'],['DELETE','OLD'],['UPDATE','NEW']]){
   db.exec('CREATE TRIGGER count_'+verb+' AFTER '+verb+' ON oc_data BEGIN INSERT INTO events VALUES(substr('+row+'.path,1,instr('+row+'.path,\'/\')-1)); END');
  }
 }});
 stage('orders');
 const api=Group.open(opts);
 try{
  await api.refreshPrepared();
  const old=api.preview();
  stage('preview');
  const ack=await x.receive();
  stage('receive');
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),44);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),2);
  a.throws(()=>api.confirm(old));
  await api.refreshPrepared({receiptId:'receipt01'});
  const ticket=api.preview(),deleted=api.confirm(ticket);
  stage('group');
  const reversal=await x.annul();
  stage('annul');
  a.deepEqual(api.resolve(ticket),deleted);
  a.deepEqual(x.recover('receipt'),ack);
  a.deepEqual(x.recover('annul'),reversal);
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),40);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),0);
  a.equal(x.db.point('sisventas/ventas/s/totalPagado'),100);
  stage('resolve');
  a.deepEqual(results.resolve.rows,{});
  return results;
 }finally{api.close();}
}
test('F2/F4 physical events and signed decision parity',async t=>{
 const before=await trial(t,false),after=await trial(t,true);
 t.diagnostic(JSON.stringify({before,after}));
 for(const [name,b] of Object.entries(before)){
  const r=after[name];
  a.equal(r.reads,b.reads);
  a.equal(r.acks,b.acks);
  for(const [domain,n] of Object.entries(b.rows)){
   if(['sv_client_accounts','sv_commercial_pages'].includes(domain))a.ok((r.rows[domain]||0)<=n);
   else a.equal(r.rows[domain],n,domain);
  }
 }
 for(const stage of ['orders','receive']){
  a.ok(after[stage].writes<before[stage].writes);
  a.ok(after[stage].bytes<before[stage].bytes);
  a.ok(after[stage].rows.sv_client_accounts<before[stage].rows.sv_client_accounts);
 }
 a.ok(after.orders.rows.sv_commercial_pages<before.orders.rows.sv_commercial_pages);
 a.equal(after.orders.acks,3);
 a.equal(after.receive.acks,1);
 a.equal(after.annul.acks,1);
});
test('Only an unchanged exact value inside the same transaction can be skipped',()=>{
 const p='sv_client_accounts/v1/sales/s',calls=[];
 const store=distinct(()=>({atomic:fn=>fn({read:()=>({n:0,flag:false}),write:(k,v)=>calls.push([k,v])})}))();
 store.atomic(tx=>{
  const row=tx.read(p);
  tx.write(p,{flag:false,n:0});
  a.equal(calls.length,0);
  row.n=false;
  tx.write(p,row);
  tx.write(p,{flag:false,n:0});
  tx.read(p);
  tx.write(p+'/flag',true);
  tx.write(p,{flag:false,n:0});
  tx.read(p);
  tx.write('sv_client_accounts/v1/sales',null);
  tx.write(p,{flag:false,n:0});
  tx.read(p);
  tx.write(p,null);
  for(const k of ['sv_labor_guard','sv_client_accounts_config','sv_labor_receipts/1','sisventas/inventario_operativo/p0']){
   tx.write(k,tx.read(k));
  }
  tx.read(p);
 });
 store.atomic(tx=>tx.write(p,{n:0,flag:false}));
 a.equal(calls.length,12);
 a.equal(calls[0][1].n,false);
});
test('SQLite rollback, second connection and absent destinations',async t=>{
 const {base}=require('./helpers/oc-integral-sqlite.cjs');
 const x=await fixture(t,{setup});
 const open=require('../cotizador/purchase-receipt-sqlite-v4').open;
 const store=distinct(open)(x.file,base),peer=open(x.file,base);
 const p='sv_client_accounts/v1/sales/fictional';
 try{
  store.atomic(tx=>{a.equal(tx.read(p),null);tx.write(p,{v:0});});
  a.throws(()=>store.atomic(tx=>{
   tx.write(p,tx.read(p));tx.write(p,{v:1});throw Error('cancel');
  }),/cancel/);
  a.deepEqual(x.db.point(p),{v:0});
  peer.atomic(tx=>tx.write(p,{v:2}));
  a.throws(()=>store.atomic(tx=>{
   if(tx.read(p).v!==0)throw Error('OLD');
   tx.write(p,{v:0});
  }),/OLD/);
  a.deepEqual(x.db.point(p),{v:2});
  store.atomic(tx=>{tx.read(p);tx.write(p,null);});
  a.equal(x.db.point(p),null);
 }finally{peer.close();store.close();}
});
