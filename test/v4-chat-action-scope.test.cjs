'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs'),Chat=require('../js/core/chat-read-model');
function fixture(){
 const writes=[],notes=[],gate=Promise.withResolvers();
 const c={_chatCargaId:1,_chatCanal:'general',currentUser:'Ficticio',currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u',getIdToken:async()=>'ficticio'}},
 fbDB:{app:{options:{databaseURL:'https://demo.invalid'}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,_chatListaVisible:[{fbKey:'m',texto:'Anterior',autorUid:'u'}],
 chatPuedeAccederCanal:()=>true,svPrompt:()=>gate.promise,svConfirm:()=>gate.promise,notify:m=>notes.push(m),
 fbRef:(_,p)=>p,fbPush:()=>({key:'k'}),fbUpdate:async(_,changes)=>{writes.push(changes);await gate.promise},crypto:{randomUUID:()=>'nonce'},
 SVChatHeaderModel:{chat:()=>({ts:1})},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},AbortSignal,
 fetch:async(_,o)=>{writes.push(JSON.parse(o.body));return {ok:true,json:async()=>({ok:true})}}};
 c.window=c;c.SVChatReadModel=Chat.create(c);
 vm.runInNewContext(fs.readFileSync('js/core/chat-security.js','utf8'),c);
 load(c,['svCapturarContextoOperacion','chatMensajeEditable','chatMensajeModificable','chatModificarMensaje','chatReaccionarMensaje']);
 return {c,writes,notes,gate};
}
const changes={usuario:c=>{c.currentUserUid='b';c.fbAuth.currentUser={uid:'b',getIdToken:async()=>'otro'}},rol:c=>c.currentRole='otro',
 revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,epoch:c=>c._svOperacionesSesionEpoch++,base:c=>c.fbDB.app.options.databaseURL='https://otro.invalid',vista:c=>c._impersonacionOriginal={},permiso:c=>c.chatPuedeAccederCanal=()=>false};
for(const [name,change] of Object.entries({...changes,canal:c=>c._chatCanal='tecnicos',mensaje:c=>c._chatListaVisible[0].texto='Distinto',vigente:()=>{}})){
 for(const action of ['editar','eliminar'])test('Chat '+action+' tras confirmar '+name,async()=>{
  const {c,writes,notes,gate}=fixture();const p=c.chatModificarMensaje('m',action);
  change(c);gate.resolve(action==='editar'?'Nuevo':true);await p;
  a.equal(writes.length,name==='vigente'?1:0);a.equal(notes.length,0);
 });
}
for(const [name,change] of Object.entries(changes)){
 test('Chat preparación de modificación '+name,async()=>{
  const {c,writes,gate}=fixture();c.fbAuth.currentUser.getIdToken=()=>gate.promise;
  const p=c.SVChatSecurity.modify('general','m','editar',{texto:'nuevo'});change(c);gate.resolve('demo');
  await a.rejects(p);a.equal(writes.length,0);
 });
 for(const action of ['send','markRead','clear'])test('Chat acuse '+action+' '+name,async()=>{
  const {c,writes,gate}=fixture();const p=c.SVChatReadModel[action]('general',action==='send'?{texto:'Hola'}:['m']);
  change(c);gate.resolve();await a.rejects(p);a.equal(writes.length,1);
 });
 test('Chat cabeceras retiradas '+name,()=>{
  let next,fail,count=0;const {c}=fixture();c.fbOnValue=(_,x,y)=>{next=x;fail=y;return ()=>{}};
  const stop=c.SVChatReadModel.listenHeaders('general',()=>count++,()=>count++);
  change(c);next({});fail(Error('tardío'));stop();a.equal(count,0);
 });
}
test('Una respuesta anterior no puede modificar el mensaje reemplazado aunque se reutilice la clave',async()=>{
 const {c,writes,gate}=fixture(),p=c.chatModificarMensaje('m','editar');c._chatCargaId++;c._chatListaVisible=[{...c._chatListaVisible[0]}];
 gate.resolve('Nuevo');await p;a.equal(writes.length,0);
});
for(const outcome of ['vigente','otra vista','otra base','cambio durante envío'])test('Doble limpieza y '+outcome,async()=>{
 const {c,notes,gate}=fixture(),target=[],ack=Promise.withResolvers(),started=Promise.withResolvers();
 c.fbRemove=()=>a.fail('Sin borrado alternativo');c.tienePermiso=()=>true;c.fbUpdate=async(_,patch)=>{target.push(Object.keys(patch));started.resolve();await ack.promise};
 load(c,['chatAdminLimpiar']);const pending=[c.chatAdminLimpiar(),c.chatAdminLimpiar()];
 if(outcome==='otra vista')c._chatCargaId++;
 if(outcome==='otra base')changes.base(c);
 gate.resolve(true);
 if(outcome==='cambio durante envío'){await started.promise;changes.usuario(c)}
 ack.resolve();await Promise.all(pending);
 a.deepEqual(target,outcome.startsWith('otra')?[]:[['sv_chat/general','sv_chat_headers/general']]);
 a.equal(notes.length,outcome==='vigente'?1:0);
});
test('Al cambiar base se retiran directorio, historial, cabeceras y callbacks',()=>{
 const {c}=fixture(),handlers={},active=new Map(),stops=[];let removed=0;
 Object.assign(c,{document:{addEventListener:(k,f)=>handlers[k]=f},_chatNoLeidos:{},chatRetirarContenido(){removed++},
  chatActualizarBadges(){},chatDetectarMensajesNuevos:()=>[],chatEstaLeyendo:()=>false,chatPuedeAccederCanal:k=>k==='general',
  fbRef:(_,p)=>p,fbOnValue:(p,f)=>{active.set(p,f);return ()=>{active.delete(p);stops.push(p)}}
 });
 vm.runInNewContext(fs.readFileSync('js/modules/chat-access.js','utf8'),c);
 handlers['sisventas:session-ready']({detail:{uid:'u'}});
 active.get('sv_chat_roles/u')({val:()=>({activo:true,rol:'admin'})});
 const previous=active.get('sv_chat_directorio');previous({val:()=>({u:{nombre:'Anterior'}})});
 a.equal(active.size,3);changes.base(c);handlers['sisventas:database-changed']();
 previous({val:()=>({u:{nombre:'Tardío'}})});a.equal(active.size,0);a.equal(stops.length,3);
 a.equal(removed,1);a.equal(c._chatDirectorio.u,undefined);a.equal(c.chatHeadersSnapshot('general'),null);
});
test('Retirar chat limpia texto, nombre del adjunto, archivo, menú, historial y cámara',()=>{
 const {c}=fixture(),nodes={},closed=[];
 for(const id of ['chat-foto-input','chat-input','chat-buscar','chat-adjunto-estado','chat-messages','chat-history-controls','chat-online-banner']){
  nodes[id]={textContent:'Privado',value:'anterior',remove(){delete nodes[id]},replaceChildren(){this.textContent=''}};
 }
 Object.assign(c,{document:{getElementById:id=>nodes[id]},clearTimeout,_chatListener:()=>closed.push('historial'),_chatTypingListener:()=>closed.push('escribiendo'),_chatTypingTimer:null,_chatHistory:{},chatCerrarMenuMensaje:()=>closed.push('menú'),_chatCamaraCerrar:()=>closed.push('cámara'),chatCancelReply(){},chatAudioCancelar(){},chatCerrarAdjuntos(){}});
 load(c,['chatRetirarContenido']);c.chatRetirarContenido();
 a.equal(c._chatHistory,null);a.deepEqual(closed,['historial','escribiendo','menú','cámara']);
 a.equal(nodes['chat-adjunto-estado'].textContent,'');a.equal(nodes['chat-adjunto-estado'].hidden,true);
 for(const k of ['chat-foto-input','chat-input','chat-buscar'])a.equal(nodes[k].value,'');
 a.equal(nodes['chat-online-banner'],undefined);a.equal(nodes['chat-history-controls'],undefined);
});
