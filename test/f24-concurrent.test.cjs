'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const P=require('./helpers/f4-point.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');

function participant(t,file,actor){
 const code=`
 const P=require(process.argv[1]);
 const api=P.open({kind:'v4-fictional',file:process.argv[2],
  session:()=>JSON.parse(process.argv[3]),checkpoint:name=>{if(name==='staged')staged++;}});
 let staged=0;
 process.once('message',ticket=>{
  try{
   const result=api.confirm(ticket);
   process.send({staged,result});
  }catch(e){
   if(e.errcode!==5||staged)throw e;
   process.send({staged,busy:true});
  }finally{api.close();process.disconnect();}
 });
 process.send('ready');`;
 const child=spawn(process.execPath,['-e',code,require.resolve('./helpers/f4-point.cjs'),file,JSON.stringify(actor)],
  {windowsHide:true,stdio:['ignore','ignore','inherit','ipc']});
 t.after(()=>{if(child.exitCode===null)child.kill();});
 const done=once(child,'exit');
 const messages=[];
 child.on('message',m=>messages.push(m));
 const ready=Promise.race([once(child,'message'),done]).then(([msg])=>assert.equal(msg,'ready'));
 return {ready,async send(ticket){
  child.send(ticket);
  assert.deepEqual(await done,[0,null]);
  assert.equal(messages.length,2);
  return messages[1];
 }};
}

test('F2/F4 dos procesos confirman la misma revisión una sola vez y recuperan el mismo respaldo',{timeout:30000},async t=>{
 let opts,api;
 const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  opts={file,initial:structuredClone(initial),kind:'v4-fictional',readOC:id=>x.readOC(id),
   session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion})};
  await P.install(opts);
  api=P.open(opts);
 }});
 try{
 await x.receive();
 await api.refreshPrepared({receiptId:'receipt01'});
 const ticket=api.preview(),before=x.db.count();
 const pair=[0,1].map(()=>participant(t,opts.file,opts.session()));
 await Promise.all(pair.map(p=>p.ready));
 const replies=await Promise.all(pair.map(p=>p.send(ticket)));
 assert.equal(replies[0].staged+replies[1].staged,1);
 const ack=api.resolve(ticket);
 assert.equal(ack.status,'committed');
 assert.ok(ack.backupHash);
 for(const r of replies){
  if(r.busy){
   const reopened=P.open({kind:opts.kind,file:opts.file,session:opts.session});
   try{assert.deepEqual(reopened.resolve(ticket),ack);}finally{reopened.close();}
  }else assert.deepEqual(r.result,ack);
 }
 assert.equal(x.db.count(),before+1);
 assert.equal(x.db.point('sisventas/clientes_unificados/demoSites'),null);
 await x.annul();
 assert.deepEqual(api.resolve(ticket),ack);
 assert.equal(x.db.count(),before+2);
 for(const kind of ['receipt','annul'])assert.equal(x.recover(kind).committed,true);
 }finally{api.close();}
});
