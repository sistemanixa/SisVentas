'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Group=require('./helpers/f4-point.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {meter}=require('./helpers/point-store-meter.cjs');

const {arm,resume}=require('./helpers/f4-point-resume.cjs');
const {capture,buckets}=require('./helpers/oc-blocks-operator.cjs');
const {prepare,unpack}=require('./helpers/oc-search-blocks-v2.cjs');
const {set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {base}=require('./helpers/oc-integral-sqlite.cjs');
test('V2 F2/F4 · una base, seis decisiones y comprobantes históricos sin lecturas de colecciones',async t=>{
 const costs=meter(),factory=costs.storeFactory;
 let cursor=0,opts,api;
 const stages={};
 function stage(name){
  const events=costs.report().slice(cursor);
  cursor+=events.length;
  a.ok(events.length>0);
  a.ok(events.every(e=>e.outcome!=='open'));
  const sum=field=>events.reduce((n,e)=>n+(e[field]||0),0);
  stages[name]={reads:sum('reads'),readBytes:sum('readBytes'),writes:sum('writes'),writeBytes:sum('writeBytes'),
   searchRows:sum('searchRows'),receipts:events.filter(e=>e.outcome==='committed').reduce((n,e)=>n+e.receipts,0)};
 }
 const x=await fixture(t,{setup:async initial=>{await setup(initial);for(const p of buckets)set(initial,p+"/foreign/k","x".repeat(100000));},storeFactory:factory,preparationFactory:factory,
  async afterSeed({file,initial,current,sessionId}){
   opts={file,kind:'v4-fictional',initial:structuredClone(initial),storeFactory:factory,
    session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion}),
    readOC:id=>x.readOC(id)};
   await Group.install(opts);
   stage('install');
  }});
 stage('prepare');
 a.equal(stages.prepare.receipts,3);
 const client=factory(x.file,base);
 x.readPoint=p=>{const s=client.snapshot();try{return s.read(p);}finally{s.close();}};
 x.storeFactory=factory;x.f4Archive=true;
 const original={};
 async function send(purpose){
  await capture(x,purpose,async intent=>{
   const {ticket,commit}=await prepare(x,purpose,intent);
   original[purpose]=ticket;
   stage(purpose+'Plan');
   return commit(ticket);
  });
  stage(purpose+'Commit');
  a.equal(stages[purpose+'Commit'].receipts,1);
 }
 api=Group.open(opts);
 try{
  const review=await api.refreshPrepared();
  const publicKeys={receipt:x.keys.receipt.publicKey,annul:x.keys.annul.publicKey};
  arm({...opts,publicKeys},review);
  stage('arm');
  delete opts.initial;
  await send('receipt');
  a.throws(()=>api.confirm(review));
  api.close();api=null;
  stage('conflict');
  a.equal(stages.conflict.writes,0);
  const ticket=resume(opts);
  stage('resume');
  api=Group.open(opts);
  const deleted=api.confirm(ticket);
  api.close();api=null;
  stage('delete');
  await send('annul');
  api=Group.open(opts);
  a.deepEqual(api.resolve(ticket),deleted);
  stage('resolve');
  for(const purpose of ['receipt','annul']){
   const sealed=x.readOC(purpose+'01');
   const {ticket:copy,old}=unpack(sealed,publicKeys[purpose]);
   a.deepEqual(copy,original[purpose]);
   const bad=structuredClone(sealed);
   bad.backup.frame.searchBlocks[0].terms.pop();
   a.throws(()=>unpack(bad,publicKeys[purpose]),/archive/);
   a.throws(()=>require('./helpers/demo-frame-observer-399.cjs').observe(sealed.backup.frame),/schema/);
   const db=new (require('node:sqlite').DatabaseSync)(':memory:');
   try{
    db.exec('CREATE TABLE previous(path TEXT PRIMARY KEY,body TEXT NOT NULL)');
    const insert=db.prepare('INSERT INTO previous VALUES(?,?)');
    for(const path of Object.keys(copy.body.patch))insert.run(path,JSON.stringify(old[path]));
    const read=p=>JSON.parse(db.prepare('SELECT body FROM previous WHERE path=?').get(p).body);
    for(const p of Object.keys(copy.body.patch))a.deepEqual(read(p),old[p]);
    a.equal(read('sisventas/ventas/s').items[0].costoTotalCompra,purpose==='receipt'?40:44);
    a.equal(read('sisventas/inventario_operativo/p0').general,purpose==='receipt'?0:2);
    a.equal(read('sv_purchase_receipt_origins/v1/receipt01')===null,purpose==='receipt');
    a.equal(read('sv_labor_guard'),null);
   }finally{db.close();}
   stage('restore'+purpose);
   a.equal(stages['restore'+purpose].writes,0);
  }
  a.equal(Object.values(stages).reduce((n,s)=>n+s.receipts,0),6);
  a.equal(x.db.point('sisventas/ventas/s/totalPagado'),100);
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),40);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),0);
  a.equal(x.db.point('sisventas/clientes_unificados/demoSites'),null);
  t.diagnostic(JSON.stringify(stages));
 }finally{api?.close();client.close();}
});
