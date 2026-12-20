'use strict';
// Proceso hijo exclusivo del ensayo. Sin SDK, sesión real ni almacenamiento heredado.
const a=require('node:assert/strict');
const Controller=require('../../js/core/v4/admin-delete-controller');
const Bridge=require('./f4-ui-bridge.cjs'),Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const target={scope:'grupo',groupKey:'demoSites'};
let phase,host,api,preview,view,actor,options,storage;
function connect(){
 const h=Bridge.open({phase,options,view,storage,reload:()=>{}});
 view.SVClientGroupPort=h.port;
 return h;
}
function init({file,sessionId,crash}){
 const kind='v4-fictional';
 actor={uid:'u',authUid:'u',accessVersion:1,sessionId};
 options={kind,file,sharedJournal:true,session:()=>({...actor}),
  checkpoint:stage=>{if(crash&&stage==='committed')process.exit(73);}};
 const map=new Map();
 storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const db=Store.open(file,base),v=db.snapshot();
 try{
  const keys=['demoMain','demoSecond','demoKeep'];
  const clientesData=keys.filter(k=>v.read('sisventas/clientes/'+k)).map(fbKey=>({...v.read('sisventas/clientes/'+fbKey),fbKey}));
  view={clientesData,clientesUnificadosIndice:{demoMain:v.read('sisventas/clientes_unificados_indice/demoMain')},
   fbDB:Object.freeze({kind,file:require('node:fs').realpathSync(file)}),
   currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},esAdmin:()=>true,
   tienePermiso:k=>k==='clientes.eliminar',svCapturarContextoOperacion:()=>()=>true,
   clienteRaizRegistro:c=>c,clientesDelGrupo:()=>clientesData};
 }finally{v.close();db.close();}
 host=connect();api=Controller.create(host.port);
 return {pid:process.pid,rows:view.clientesData.length};
}
async function act(msg){
 switch(msg.op){
 case 'init':phase=msg.phase;return init(msg);
 case 'withdraw':{
  const request=api.request({scope:'domicilio',groupKey:'demoSites',clientKey:'demoMain'});
  return api.confirm(await api.preview(request));
 }
 case 'preview':
  preview=await api.preview(api.request(target));
  a.equal(preview.counts.domicilios,2);a.equal(preview.counts.clientes,3);
  return Controller.ticket(preview);
 case 'blocked':{
  const ref=api.pending();
  a.ok(ref);
  a.throws(()=>api.request(target));
  await a.rejects(host.port.send('preview',{target,reverseSales:[]}),/F4_JOURNAL_BUSY/);
  await a.rejects(host.port.send('confirm',ref),/F4_JOURNAL_BUSY/);
  return ref;
 }
 case 'other':{
  const ref=api.pending();
  a.ok(ref);
  actor.uid=actor.authUid=view.currentUserUid=view.fbAuth.currentUser.uid='otro';
  let prompts=0;
  a.throws(()=>api.pending(),{code:'SV_DELETE_SESSION'});
  await a.rejects(host.consult(()=>{prompts++;return true;}));
  for(const action of ['confirm','resolve','backup','cancel'])await a.rejects(host.port.send(action,ref),/F4_UI_UNAVAILABLE/);
  a.throws(connect,/F4_PORT_REVIEW/);
  a.equal(prompts,0);return true;
 }
 case 'confirm':await api.confirm(preview);throw Error('faltó la salida tras commit');
 case 'recover':return host.consult(id=>id===msg.id);
 case 'empty':return api.pending()===null;
 case 'close':host?.close();process.disconnect();return;
 default:throw Error('acción de prueba inválida');
 }
}
process.on('message',async msg=>{
 try{const result=await act(msg);if(process.connected)process.send({result});}
 catch(e){process.send({error:e.stack});}
});
