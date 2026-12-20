'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs');
const Chain=require('./helpers/f4-site-chain.cjs'),Port=require('./helpers/f4-controller-port.cjs');
const {target}=require('./helpers/f4-group-contract.cjs');
const group='sisventas/clientes_unificados/demoSites';
function controller(){
 const ctx={SVAdminDeleteControllerV4:Controller};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
 return ctx.SVClientGroupReview.review;
}
async function prepare(t){
 let options;
 const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  options={file,kind:'v4-fictional',session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion})};
  const opts={...options,initial:structuredClone(initial)};
  await Point.install(opts);await Site.prepareSites(opts);await Chain.install(opts);
  const writer=Point.open({...opts,readOC:id=>x.readOC(id)});
  options.prepare=async()=>{try{return await writer.refreshPrepared({receiptId:'receipt01'});}finally{writer.close();}};
 }});
 await x.receive();
 const prior=await options.prepare();delete options.prepare;
 const journal=new Map(),storage={getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)};
 const one=Site.open({...options,clientKey:'demoMain',storage});
 let receipt;
 try{
  receipt=await controller()({port:one.port,current:one.port.current,keys:['demoMain'],names:['Domicilio · demoMain'],
   title:'Grupo',target:{scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'},report:a.fail,ask:async text=>{
    a.match(text,/únicamente este domicilio/);a.match(text,/Credenciales a eliminar: 1/);return true;
   }});
 }finally{one.close();}
 a.equal(receipt.status,'committed');a.equal(journal.size,0);
 const renewed=await Chain.renew(options,receipt);
 const view={target,primary:'demoMain',anchorKey:'demoMain',keys:['demoMain','demoSecond','demoKeep']};
 const actions=[];
 function connect(checkpoint){
  const host=Port.openAfterPrimary({...options,storage,selection:()=>view,observe:event=>actions.push(event),checkpoint});
  const {port}=host,review=controller();
  return {...host,review:(ask,report=a.fail)=>review({...view,port,current:port.current,title:'Grupo',
   names:['Domicilio · demoSecond','Domicilio · demoKeep'],ask,report})};
 }
 return {x,options,prior,receipt,renewed,journal,view,connect,actions};
}
function confirm(text){
 a.match(text,/grupo completo/);a.match(text,/Ficha principal sin domicilio/);
 a.match(text,/Credenciales a eliminar: 2/);a.doesNotMatch(text,/Domicilio · demoMain/);
 a.match(text,/Domicilio · demoSecond/);a.match(text,/Domicilio · demoKeep/);
 return true;
}
test('F4 dos preguntas independientes, pérdida del acuse del grupo y consulta tras anulación',async t=>{
 const {x,options,receipt,renewed,journal,connect,actions}=await prepare(t);
 const count=x.db.count(),op=connect(stage=>{if(stage==='committed')throw Error('sin acuse');});
 try{
  const pending=await op.review(confirm);
  a.equal(pending.status,'unknown');
  a.deepEqual(JSON.parse([...journal.values()][0]),Controller.ticket(renewed));
  a.deepEqual(actions,['preview','confirm']);
 }finally{op.close();}
 a.equal(x.db.point(group),null);a.equal(x.db.count(),count+1);
 await x.annul();
 const fresh=connect(),reports=[];
 try{
  await fresh.review(text=>{a.ok(text.includes(renewed.id));return true;},message=>reports.push(message));
  a.equal(reports.length,1);a.match(reports[0],/confirmada/);
  a.deepEqual(actions,['preview','confirm','resolve']);a.equal(journal.size,0);
  const api=Controller.create(fresh.port);
  // El corte de vista previa y el de decisión son diferentes.
  await a.rejects(api.backup(renewed),{code:'SV_DELETE_BACKUP'});
  const ack=await api.backup(Controller.ticket(renewed));
  a.notEqual(ack.cutId,renewed.cutId);
  api.dispose();
  const history=await Chain.recover(options,receipt,renewed);
  a.deepEqual(history.ack,ack);
  a.equal(history.beforeGroup[group].cantidadSedes,2);a.equal(history.beforeSite[group].cantidadSedes,3);
  a.equal(x.db.count(),count+2);
 }finally{fresh.close();}
});
test('F4 cancelar el grupo conserva el ancla y exige otro ticket',async t=>{
 const {x,options,renewed,connect,prior}=await prepare(t),host=connect(),count=x.db.count();
 try{
  const cancel=await host.review(text=>!confirm(text));
  a.equal(cancel.status,'cancelled');
  a.equal(x.db.count(),count);a.equal(x.db.point(group).cantidadSedes,2);
  const old=Chain.open(options);
  try{a.throws(()=>old.confirm(renewed));a.throws(()=>old.confirm(prior));}finally{old.close();}
  const result=await host.review(confirm);
  a.equal(result.status,'committed');a.notEqual(result.id,renewed.id);
  a.equal(x.db.count(),count+1);
 }finally{host.close();}
});
test('F4 sin prueba de ancla o con otra ficha no se ofrece confirmar el grupo',async t=>{
 const {x,view,connect,options}=await prepare(t),host=connect(),count=x.db.count();
 let questions=0;
 const ask=()=>{questions++;return true;};
 try{
  for(const anchor of [null,'demoSecond','c']){
   view.anchorKey=anchor;
   await a.rejects(host.review(ask),/F4_PORT_REVIEW/);
  }
  view.anchorKey='demoMain';view.keys[1]='c';
  await a.rejects(host.review(ask),/F4_PORT_REVIEW/);
  view.keys[1]='demoSecond';
  const plain=Port.open({...options,storage:{},selection:()=>view});
  try{await a.rejects(plain.port.send('preview',{target,reverseSales:[]}));}finally{plain.close();}
  x.db.mutate('sisventas/clientes/demoMain/dir','Reapareció');
  await a.rejects(host.review(ask),/F4_PORT_REVIEW/);
  a.equal(questions,0);a.equal(x.db.count(),count);a.ok(x.db.point(group));
 }finally{host.close();}
});
test('F4 perder la evidencia de sede con la pregunta abierta impide el commit',async t=>{
 const {x,connect,receipt,journal,renewed,actions}=await prepare(t),host=connect(),count=x.db.count();
 try{
  const result=await host.review(text=>{
   confirm(text);x.db.mutate('_local_f4/site/archives/'+receipt.id,null);return true;
  });
  a.equal(result.status,'unknown');a.equal(journal.size,1);
  const reports=[];
  const at=actions.length;
  await host.review(a.fail,text=>reports.push(text));
  a.deepEqual(actions.slice(at),['resolve']);
  a.equal(reports.length,1);
  a.match(reports[0],/No se pudo consultar la operación anterior/);
  a.doesNotMatch(reports[0],/F4_PORT_REVIEW/);
  await a.rejects(host.port.send('resolve',Controller.ticket(renewed)),/F4_PORT_REVIEW/);
  a.equal(journal.size,1);a.equal(x.db.count(),count);a.ok(x.db.point(group));
 }finally{host.close();}
});
