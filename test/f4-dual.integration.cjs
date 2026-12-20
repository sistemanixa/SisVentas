'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs');
const Chain=require('./helpers/f4-site-chain.cjs');
const group='sisventas/clientes_unificados/demoSites';
async function prepare(t){
 let options;
 const hosts=[];t.after(()=>hosts.forEach(h=>h.close())); const x=await fixture(t,{setup,afterSeed:async({file,initial,current,sessionId})=>{
  options={file,kind:'v4-fictional',session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion})};
  const opts={...options,initial:structuredClone(initial)};
  await Point.install(opts);await Site.prepareSites(opts);await Chain.install(opts);
  const writer=Point.open({...opts,readOC:id=>x.readOC(id)});
  options.prepare=async()=>{try{return await writer.refreshPrepared({receiptId:'receipt01'});}finally{writer.close();}};
 }});
 await x.receive();
 await options.prepare();delete options.prepare;
 function bind(phase='principal',loss=false){
  const journal=new Map(),storage={getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)};
  const view={currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},
   fbDB:Object.freeze({kind:options.kind,file:require('node:fs').realpathSync(options.file)}),
   esAdmin:()=>true,tienePermiso:k=>k==='clientes.eliminar',svCapturarContextoOperacion:()=>()=>true,
   clienteRaizRegistro:c=>c,clientesDelGrupo:()=>view.clientesData};
  function reload(){
   const read=(path,k)=>x.db.point('sisventas/'+path+'/'+k);
   const ids=['demoMain','demoSecond','demoKeep'];
   view.clientesData=ids.filter(k=>read('clientes',k)).map(fbKey=>({...read('clientes',fbKey),fbKey}));
   view.clientesUnificadosIndice=Object.fromEntries(ids.map(k=>[k,read('clientes_unificados_indice',k)]));
  }
  reload();
  const host=require('./helpers/f4-ui-bridge.cjs').open({phase,view,storage,reload,options:{...options,sharedJournal:true,
   checkpoint:stage=>{if(loss&&stage==='committed')throw Error('sin respuesta');}}});
  hosts.push(host);view.SVClientGroupPort=host.port;
  return {...host,api:Controller.create(host.port),journal,view};
 }
 return {bind,x,options};
}
const site={scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'},all={scope:'grupo',groupKey:'demoSites'};
const slot='_local_f4/journal/demoSites';
test('F4 dos ventanas, acuse incierto, relevo y diario ajeno',async t=>{
 const {bind,x,options}=await prepare(t),one=bind('principal',true),two=bind(),start=x.db.count();
 const foreign='sv.admin.delete.v4:'+JSON.stringify([two.port.databaseId,'other']);
 two.journal.set(foreign,'otro intento');
 const p=await one.api.preview(one.api.request(site));
 a.deepEqual(two.api.pending(),Controller.ticket(p));
 a.throws(()=>two.api.request(site));a.throws(()=>bind('grupo').api.request(all));
 a.equal((await one.api.confirm(p)).status,'unknown');
 one.close();
 const receipt=await two.consult(id=>id===p.id);
 a.equal(receipt.status,'committed');a.equal(x.db.count(),start+1);
 a.equal(two.journal.get(foreign),'otro intento');a.equal(x.db.point(slot),null);
 await Chain.renew(options,receipt);
 const g=bind('grupo',true),h=bind('grupo');
 const review=await g.api.preview(g.api.request(all));
 a.throws(()=>h.api.request(all));a.throws(()=>two.api.request(site));
 a.equal((await g.api.confirm(review)).status,'unknown');g.close();
 a.equal((await h.consult(id=>id===review.id)).status,'committed');
 a.equal(x.db.point(group),null);a.equal(x.db.count(),start+2);a.equal(x.db.point(slot),null);
});
test('F4 dos vistas simultáneas, sólo la reserva ganadora puede avanzar y cancelar la invalida',async t=>{
 const {bind,x}=await prepare(t),hosts=[bind(),bind()],count=x.db.count();
 const results=await Promise.allSettled(hosts.map(h=>h.api.preview(h.api.request(site))));
 a.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const i=results.findIndex(r=>r.status==='fulfilled'),p=results[i].value;
 const peer=bind();
 a.equal((await peer.consult(id=>id===p.id)).status,'prepared');
 a.equal((await peer.api.cancel(peer.api.pending())).status,'cancelled');
 a.equal(x.db.point(slot),null);
 await a.rejects(hosts[i].api.confirm(p));
 a.equal(x.db.count(),count);a.equal(x.db.point(group).cantidadSedes,3);
});

test('F4 revocación conserva ticket, recuperar no rehabilita el plan vencido',async t=>{
 const {bind,x,options}=await prepare(t),one=bind('principal',true),two=bind(),start=x.db.count();
 const p=await one.api.preview(one.api.request(site));
 a.equal((await one.api.confirm(p)).status,'unknown');one.close();
 const pending=x.db.point(slot),profile=x.db.point('sv_chat_roles/u');
 x.db.mutate('sv_chat_roles/u',{...profile,activo:false});
 let prompts=0;
 await a.rejects(two.consult(()=>{prompts++;return true;}));
 a.equal(prompts,0);a.equal(x.db.point(slot),pending);
 x.db.mutate('sv_chat_roles/u',profile);

 const receipt=await two.consult(id=>id===p.id);
 a.equal(receipt.status,'committed');a.equal(x.db.point(slot),null);
 await a.rejects(Chain.renew(options,receipt),/F4_CHAIN_REVIEW/);
 a.equal(x.db.count(),start+1);a.equal(x.db.point(group).cantidadSedes,2);
});
