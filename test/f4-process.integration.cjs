'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs');
const Chain=require('./helpers/f4-site-chain.cjs');
const group='sisventas/clientes_unificados/demoSites';
async function prepare(t,children){
 let options;
 t.after(async()=>{for(const child of children)await child.close();}); const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  options={file,kind:'v4-fictional',session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion})};
  const opts={...options,initial:structuredClone(initial)};
  await Point.install(opts);await Site.prepareSites(opts);await Chain.install(opts);
  const writer=Point.open({...opts,readOC:id=>x.readOC(id)});
  options.prepare=async()=>{try{return await writer.refreshPrepared({receiptId:'receipt01'});}finally{writer.close();}};
 }});
 await x.receive();
 await options.prepare();delete options.prepare;
 const principal=await start(children,x,false,'principal');
 const receipt=await principal.call('withdraw');
 a.equal(receipt.status,'committed');await principal.close();
 a.equal(x.db.point(slot),null);
 await Chain.renew(options,receipt);
 return x;
}
const {fork}=require('node:child_process');
const slot='_local_f4/journal/demoSites';
async function start(children,x,crash=false,phase='grupo'){
 const child=fork(require.resolve('./helpers/f4-process-worker.cjs'),[],{execArgv:[]});
 const exit=new Promise((resolve,reject)=>{
  child.once('error',reject);child.once('exit',resolve);
 });
 async function call(op,args={}){
  const answer=new Promise((resolve,reject)=>child.once('message',m=>m.error?reject(Error(m.error)):resolve(m.result)));
  child.send({op,...args});
  return Promise.race([answer,exit.then(code=>{throw Error('salida inesperada '+code);})]);
 }
 const worker={call,async crash(){child.send({op:'confirm'});a.equal(await exit,73);},
  async close(){if(child.connected)child.send({op:'close'});await exit;}};
 children.push(worker);
 const state=await call('init',{phase,file:x.file,sessionId:x.sessionId,crash});
 return {...worker,...state};
}
// Todos los participantes del relevo usan sharedJournal. Los puertos antiguos
// carecen de esta reserva. Antes del relevo deben quedar fuera de servicio y
// sus pendientes deben estar conciliados en origen. No hay exclusión contra
// un emisor externo al contrato. La preparación de sede termina antes del relevo.
test('F4 grupo con ancla, pares independientes, salida sin ACK y reinicio', {timeout:30000},async t=>{
 const children=[],x=await prepare(t,children),n=x.db.count();
 const writer=await start(children,x,true),peer=await start(children,x);
 a.notEqual(writer.pid,peer.pid);a.equal(writer.rows,3);
 const ref=await writer.call('preview');
 const held=x.db.point(slot);
 a.deepEqual(await peer.call('blocked'),ref);
 a.equal(await peer.call('other'),true);
 a.equal(x.db.point(slot),held);a.equal(x.db.count(),n);
 await peer.close();
 const observer=await start(children,x);
 await writer.crash();
 a.equal(x.db.count(),n+1);a.equal(x.db.point(group),null);
 const pending=x.db.point(slot);
 a.equal(JSON.parse(pending).stage,'pending');
 a.deepEqual(await observer.call('blocked'),ref);
 a.equal(await observer.call('other'),true);
 a.equal(x.db.point(slot),pending);await observer.close();
 const restarted=await start(children,x);
 a.equal(restarted.rows,0);
 const ack=await restarted.call('recover',{id:ref.id});
 a.deepEqual(Controller.ticket(ack),ref);a.equal(ack.status,'committed');
 a.equal(x.db.point('sv_labor_receipts/'+ref.id).actorUid,'u');
 a.equal(x.db.point(slot),null);a.equal(await restarted.call('empty'),true);
 a.equal(x.db.count(),n+1);
});
