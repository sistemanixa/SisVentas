'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Group=require('./helpers/f4-point.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {meter}=require('./helpers/point-store-meter.cjs');

test('F2/F4 · una base, seis decisiones y comprobantes históricos sin lecturas de colecciones',async t=>{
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
 const x=await fixture(t,{setup,storeFactory:factory,preparationFactory:factory,
  async afterSeed({file,initial,current,sessionId}){
   opts={file,kind:'v4-fictional',initial:structuredClone(initial),storeFactory:factory,
    session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion}),
    readOC:id=>x.readOC(id)};
   await Group.install(opts);
   stage('install');
  }});
 stage('prepare');
 a.equal(stages.prepare.receipts,3);
 api=Group.open(opts);
 try{
  await api.refreshPrepared();
  const old=api.preview();
  stage('preview');
  const receipt=await x.receive();
  stage('receive');
  a.equal(stages.receive.receipts,1);
  a.ok(stages.receive.searchRows>0);
  a.throws(()=>api.confirm(old));
  stage('conflict');
  a.equal(stages.conflict.writes,0);
  await api.refreshPrepared({receiptId:'receipt01'});
  const ticket=api.preview();
  stage('refresh');
  const prior=x.db.point('sisventas/ventas/s');
  a.equal(prior.costoTotal,44);
  const deleted=api.confirm(ticket);
  stage('delete');
  a.equal(stages.delete.receipts,1);
  a.deepEqual(x.db.point('sisventas/ventas/s'),prior);
  a.equal(x.db.point('sisventas/clientes_unificados/demoSites'),null);
  api.close();api=null;
  const reversal=await x.annul();
  stage('annul');
  a.equal(stages.annul.receipts,1);
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),40);
  api=Group.open({...opts,initial:undefined,readOC:undefined});
  a.deepEqual(api.resolve(ticket),deleted);
  stage('resolveGroup');
  a.deepEqual(x.recover('receipt'),receipt);
  a.deepEqual(x.recover('annul'),reversal);
  stage('resolvePurchases');
  a.equal(stages.resolveGroup.writes+stages.resolvePurchases.writes,0);
  a.equal(x.db.count(),6);
  t.diagnostic(JSON.stringify(stages));
 }finally{api?.close();}
});
test('F2 · otro término en el índice de búsqueda impide confirmar y no se descarga',async t=>{
 const costs=meter(),path='sv_client_accounts/v1/search/all/foreign/k';
 let x;
 x=await fixture(t,{storeFactory:costs.storeFactory,beforeApply(){
  x.db.mutate(path,'x'.repeat(100000));
 }});
 await a.rejects(x.receive());
 a.equal(x.db.point(path).length,100000);
 a.equal(x.db.count(),3);
 a.ok(costs.report().some(e=>e.outcome==='rolled-back'));
});
