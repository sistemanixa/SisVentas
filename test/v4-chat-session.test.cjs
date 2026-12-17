'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function fixture(){
 let done;const delay=new Promise(r=>done=r),calls=[],notes=[],input={value:'texto de prueba',style:{}};
 const c={fbDB:{},fbStorage:{},fbAuth:{currentUser:{uid:'a'}},currentUserUid:'a',currentRole:'admin',currentUser:'Prueba',
 _chatCanal:'general',_chatReplyMsg:null,_chatAudio:null,document:{getElementById:id=>id==='chat-input'?input:null},
 chatPuedeAccederCanal:()=>true,chatInputCambio(){},tienePermiso:()=>true,svConfirm:()=>delay,fbRemove(){},
 chatSubirConLimite:()=>delay,fbStorageRef:()=>({}),fbUploadBytes(){},fbGetDownloadURL(){},chatObtenerEnlaceConLimite:async()=> 'ficticio',
 setTimeout,clearTimeout,notify:m=>notes.push(m),chatMostrarEnvioConfirmado(){},
 SVChatReadModel:{send:(path)=>{calls.push(path);return delay.then(()=>{throw Error('sin conexión')});},clear:async path=>calls.push(path)}};
 c.window=c;load(c,['svCapturarContextoOperacion','chatEnviarArchivo','chatEnviar','chatAdminLimpiar']);
 return {c,calls,notes,input,done,retire(){c.currentUserUid='b';c.fbAuth.currentUser={uid:'b'};}};
}
test('chat no restaura texto de otra cuenta ante un envío rechazado',async()=>{
 const f=fixture(),work=f.c.chatEnviar();f.retire();f.done();await work;
 assert.equal(f.input.value,'');assert.deepEqual(f.notes,[]);
});
test('chat conserva el texto al fallar el envío en la cuenta original',async()=>{
 const f=fixture(),work=f.c.chatEnviar();f.done();await work;assert.equal(f.input.value,'texto de prueba');
});
test('chat no publica un adjunto de la sesión anterior',async()=>{
 const f=fixture(),work=f.c.chatEnviarArchivo({name:'prueba.pdf',type:'application/pdf',size:3});
 f.retire();f.done({ref:{}});await work;assert.deepEqual(f.calls,[]);assert.equal(f.notes.length,1);
});
for(const mode of ['canal','sesion','permiso','vigente'])test('limpiar conversación revalida '+mode,async()=>{
 const f=fixture(),work=f.c.chatAdminLimpiar();
 if(mode==='canal')f.c._chatCanal='otro';
 if(mode==='sesion')f.retire();
 if(mode==='permiso')f.c.tienePermiso=()=>false;
 f.done(true);await work;assert.deepEqual(f.calls,mode==='vigente'?['general']:[]);
});
test('retirar el canal cancela el indicador y descarta eventos fuera de contexto',()=>{
 const {c}=fixture(),indicator={style:{}},events=[];
 Object.assign(c,{_chatTypingListener:null,fbRef:(_,p)=>p,fbOnValue:(_,fn)=>{events.push(fn);return ()=>{};}});
 c.document.getElementById=()=>indicator;
 load(c,['chatEscucharEscribiendo']);
 const emit=fn=>fn({val:()=>({x:{nombre:'Otra persona',ts:Date.now()}})});
 c.chatEscucharEscribiendo('general');emit(events[0]);assert.match(indicator.textContent,/Otra persona/);
 c.chatEscucharEscribiendo('general');emit(events[0]);assert.equal(indicator.textContent,'');
 c.fbDB={};emit(events[1]);assert.equal(indicator.textContent,'');
});
