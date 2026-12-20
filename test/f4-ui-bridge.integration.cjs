'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),Site=require('./helpers/f4-site-port.cjs');
const Chain=require('./helpers/f4-site-chain.cjs'),Port=require('./helpers/f4-controller-port.cjs');
const group='sisventas/clientes_unificados/demoSites';
function controller(){
 const ctx={SVAdminDeleteControllerV4:Controller};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
 return ctx.SVClientGroupReview.review;
}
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
 const journal=new Map(),storage={getItem:k=>journal.get(k)??null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)};
 const messages=[],questions=[],ids=['demoMain','demoSecond','demoKeep'];
 const view={currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbDB:Object.freeze({kind:options.kind,file:require('node:fs').realpathSync(options.file)}),location:{hash:'#clientes'},
  esAdmin:()=>true,tienePermiso:k=>k==='clientes.eliminar',_clienteCategoriaSede:()=> 'Domicilio',
  reconstruirCacheClientes(){},svConfirm:async msg=>{questions.push(msg);return true;},svAlert:m=>messages.push(m),notify:m=>messages.push(m),
  SVAdminDeleteControllerV4:Controller,SVClientGroupReview:{review:controller()}};
 require('./helpers/app-functions.cjs').load(view,['svCapturarContextoOperacion','svControlesCliente','clienteRaizRegistro','clientesDelGrupo','revisarBorradoClienteV4']);
 function reload(){
  const read=(path,k)=>x.db.point('sisventas/'+path+'/'+k);
  const miembros=ids.filter(k=>read('clientes',k)).map(fbKey=>({...read('clientes',fbKey),fbKey}));
  view.clientesData=miembros;
  view.clientesUnificadosIndice=Object.fromEntries(ids.map(k=>[k,read('clientes_unificados_indice',k)]));
  view._clientesRaizPorClave=Object.fromEntries(ids.map(k=>[k,miembros[0]]));
  view._clientesGrupoPorRaiz={demoMain:{miembros}};
 }
 reload();
 function bind(phase){
  const host=require('./helpers/f4-ui-bridge.cjs').open({phase,view,storage,reload,options:{...options,checkpoint:stage=>{if(stage==='committed')throw Error('sin respuesta');}}});
  hosts.push(host);view.SVClientGroupPort=host.port;return host;
 }
 return {options,view,x,journal,storage,messages,questions,bind};
}
test('F4 UI real extraída, ancla y restauración durante el relevo',async t=>{
 const {options,view,x,journal,storage,messages,questions,bind}=await prepare(t);
 const button=scope=>view.svControlesCliente(view.clientesData[0],scope).remove;
 const click=alcance=>view.revisarBorradoClienteV4({dataset:{cid:'demoMain',alcance}});
 const raw=Site.open({...options,clientKey:'demoMain',storage});
 view.SVClientGroupPort=raw.port;
 a.equal(button('domicilio'),false);raw.close();
 const first=bind('principal');
 a.equal(button('domicilio'),true);
 await click('domicilio');first.close();
 a.equal(journal.size,1,JSON.stringify(messages));
 const blocked=bind('grupo');a.equal(blocked.port.current(),false);blocked.close();
 const again=bind('principal');
 const receipt=await again.consult(()=>true);again.close();
 a.equal(receipt.status,'committed');a.equal(journal.size,0);
 const renewed=await Chain.renew(options,receipt);
 const restore=ref=>require('./helpers/f4-site-restore.cjs').restoreSite({...options,clientKey:'demoMain',ref});
 await a.rejects(restore({...receipt,backupHash:'bad'}),/DENIED/);
 const copy=await restore(receipt);
 try{a.equal(copy.point(group).cantidadSedes,3);a.equal(x.db.point(group).cantidadSedes,2);}finally{copy.close();}
 const second=bind('grupo');
 a.equal(button('domicilio'),false);a.equal(button('grupo'),true);
 await click('grupo');second.close();
 a.equal(questions.length,2,JSON.stringify(messages));a.match(questions[1],/Ficha principal sin domicilio/);
 const reopened=bind('grupo');
 view.PERMISOS_ROLES.admin.indiceRevision++;
 await a.rejects(reopened.consult(()=>true),/UNAVAILABLE/);reopened.close();
 a.equal(journal.size,1);
 view.PERMISOS_ROLES.admin.indiceRevision=1;
 const final=bind('grupo');
 a.equal((await final.consult(()=>true)).status,'committed');
 a.equal(view.clientesData.length,0);a.equal(journal.size,0);
 const recovered=await Chain.recover(options,receipt,renewed);
 a.equal(recovered.beforeSite[group].cantidadSedes,3);a.equal(recovered.beforeGroup[group].cantidadSedes,2);
});
