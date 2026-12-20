'use strict';
const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
const source=require('./helpers/active-app').readActiveApp().source,auth=fs.readFileSync('js/core/firebase.js','utf8');
const user=uid=>({uid,getIdTokenResult:async()=>({claims:{}})});
function make(active=true){
 let visible=active;const events=new EventTarget(),screen={style:{},classList:{contains:()=>visible,remove(){visible=false}},setAttribute(){}};
 events.body={classList:{add(){}}};events.getElementById=id=>id==='screen-app'?screen:null;
 let next,ended=0;const entries=[],profiles=[];
 events.addEventListener('sisventas:session-ended',()=>ended++);
 const c={document:events,CustomEvent,AbortController,console,setTimeout(){},clearTimeout(){},fbRef(){},onAuthStateChanged(_,cb){next=cb},
 fbAuth:{currentUser:active?user('u'):null},currentUserUid:active?'u':'',currentRole:active?'admin':'',isAuthenticated:active,
 PERMISOS_ROLES:{admin:{bloqueados:[]},tecnico:{bloqueados:['clientes']}},TODOS_MODULOS:[{id:'clientes'}],
 SV_SECURITY_STORAGE_V2:true,SVUserDirectory:{enabled:true,profile:async u=>{profiles.push(u.uid);return {uid:u.uid,fbKey:'fake',activo:true,rol:u.uid==='u'?'admin':'tecnico'}}},
 clientesData:active?[{fbKey:'b',nombre:'Anterior'}]:[],_clientesCacheValida:active,_clientesCacheVersion:1,
 svDetenerEscuchasModulo(){},_cerrarInterfacesAlSalir(){},svReiniciarBanderasLectura(){},svReiniciarCargaInicial(){},
 _completarLogin(){entries.push(c.currentUserUid);visible=true}};
 c.window=c;
 load(c,['_resolverRolYCompletarLogin','_clienteContextoPersistencia','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','_svTxtClave','_svClienteClaves','_svVariantesClaveCliente','_svResolverClienteRegistro','_svResolverClienteDocumento','nombreClienteVigente','invalidarCacheClientes','_limpiarDatosSesionEnMemoria','_bloquearInterfazSinSesion','_mostrarLoginSinSesion']);
 for(const path of ['js/modules/action-permissions.js','js/modules/security-storage.js','js/core/user-access.js'])vm.runInContext(fs.readFileSync(path,'utf8'),c);
 vm.runInContext(auth.slice(auth.indexOf('let authStateReceived'),auth.indexOf('window.fbCreateUser ')),c);
 vm.runInContext(source.slice(source.indexOf('var _sesionYaRestaurada = false;'),source.indexOf('function _mostrarLoginSinSesion()')),c);
 let login;const resolve=c._resolverRolYCompletarLogin;c._resolverRolYCompletarLogin=(...args)=>login=resolve(...args);
 events.dispatchEvent(new Event('firebase-ready'));
 return {c,screen,entries,profiles,ended:()=>ended,name:()=>c.nombreClienteVigente({clienteFbKey:'b',cliente:'Actual'}),emit:async u=>{c.fbAuth.currentUser=u;await next(u);await login}};
}
function withdrawn(f){
 const {c}=f;
 a.equal(f.ended(),1);a.equal(c.currentUserUid,'');a.equal(c.currentRole,'');
 a.equal(c.isAuthenticated,false);a.equal(c.tienePermiso('clientes.editar'),false);
 a.equal(c.clientesData.length,0);a.equal(c._clientesCacheValida,false);
 a.equal(f.name(),'Actual');a.equal(f.screen.inert,true);
}
function pauseProfile(f){
 const entered=Promise.withResolvers(),resume=Promise.withResolvers(),profile=f.c.SVUserDirectory.profile;
 f.c.SVUserDirectory.profile=async u=>{
  if(u.uid==='v'){entered.resolve();await resume.promise}
  return profile(u);
 };
 return {entered:entered.promise,resume:resume.resolve};
}
test('retiro inmediato antes de verificar la cuenta nueva',async()=>{
 const f=make(),{c}=f,gate=pauseProfile(f),prior=c._clienteContextoPersistencia(true);
 a.equal(prior(),true);a.equal(f.name(),'Anterior');
 const task=f.emit(user('v'));withdrawn(f);
 await gate.entered;withdrawn(f);a.equal(prior(),false);a.deepEqual(f.entries,[]);
 gate.resume();await task;
 a.deepEqual(f.entries,['v']);a.equal(c.currentRole,'tecnico');a.equal(c.tienePermiso('clientes.editar'),false);
 a.equal(c.currentUserUid,'v');a.equal(f.name(),'Actual');
});
test('preparación desplazada por otra identidad',async()=>{
 const f=make(),gate=pauseProfile(f);
 const first=f.emit(user('v'));await gate.entered;
 await f.emit(user('w'));gate.resume();await first;
 a.deepEqual(f.entries,['w']);a.equal(f.c.currentUserUid,'w');a.equal(f.ended(),1);
});
test('salida mientras la verificación sigue pendiente y reingreso',async()=>{
 const f=make(),gate=pauseProfile(f);
 const first=f.emit(user('v'));await gate.entered;
 await f.emit(null);gate.resume();await first;a.deepEqual(f.entries,[]);
 a.equal(f.c.isAuthenticated,false);a.equal(f.c.clientesData.length,0);
 await f.emit(user('u'));a.deepEqual(f.entries,['u']);a.equal(f.c.currentRole,'admin');
});
test('inicio manual en curso no instala dos veces',async()=>{
 const f=make(false),u=user('v');f.c._loginEnCurso=true;
 await f.emit(u);a.deepEqual(f.entries,[]);a.equal(f.ended(),0);
 await f.c._resolverRolYCompletarLogin(u);a.deepEqual(f.entries,['v']);
});
test('restauración inicial, salida normal y reingreso',async()=>{
 const f=make(false);await f.emit(user('u'));a.deepEqual(f.entries,['u']);
 await f.emit(null);withdrawn(f);
 await f.emit(user('v'));a.deepEqual(f.entries,['u','v']);
});
for(const view of [false,true])test('mismo UID conserva vista '+view,async()=>{
 const f=make(),{c}=f;
 if(view){c._impersonacionOriginal={uid:'u',role:'admin'};c.currentRole='tecnico';}
 await f.emit(user('u'));a.equal(f.ended(),0);a.deepEqual(f.entries,[]);
 a.equal(c.currentRole,view?'tecnico':'admin');a.equal(f.name(),'Anterior');
});
test('UID distinto retira también Ver como',async()=>{
 const f=make();f.c._impersonacionOriginal={uid:'u',role:'admin'};f.c.currentRole='tecnico';
 await f.emit(user('v'));a.equal(f.c._impersonacionOriginal,null);a.deepEqual(f.entries,['v']);a.equal(f.ended(),1);
});
test('no restaura mientras termina la salida',async()=>{
 const f=make(false);f.c._logoutPresentacionPendiente=true;
 await f.emit(user('v'));a.deepEqual(f.entries,[]);a.equal(f.c.isAuthenticated,false);
});
test('pestaña oculta retira antes de esperar visibilidad',async()=>{
 const f=make(),{c}=f;
 c.document.hidden=true;
 const task=f.emit(user('v'));withdrawn(f);a.deepEqual(f.profiles,[]);
 c.document.hidden=false;c.document.dispatchEvent(new Event('visibilitychange'));
 await task;a.deepEqual(f.entries,['v']);
});
test('un perfil que pierde vigencia durante carga de módulos no instala la cuenta',async()=>{
 const f=make(),{c}=f;
 const gate=Promise.withResolvers(),entered=Promise.withResolvers();
 c.SVSessionAssets={forRole:async()=>{entered.resolve();await gate.promise}};
 c._svOfrecerRecuperacionCarga=()=>{c._bloquearInterfazSinSesion({limpiarCredenciales:false});return true};
 const task=f.emit(user('v'));await entered.promise;
 a.deepEqual(f.entries,[]);a.equal(c.currentRole,'');a.equal(c.clientesData.length,0);
 c.svInvalidarPreparacionSeguridad();gate.resolve();await task;
 a.deepEqual(f.entries,[]);a.equal(c.currentRole,'');a.equal(c.isAuthenticated,false);
});
test('sesión nueva desplazada durante carga de módulos',async()=>{
 const f=make(),{c}=f;
 const gate=Promise.withResolvers(),entered=Promise.withResolvers();
 c.SVSessionAssets={forRole:async role=>{if(role==='tecnico'){entered.resolve();await gate.promise}}};
 const task=f.emit(user('v'));await entered.promise;
 await f.emit(user('u'));gate.resolve();await task;
 a.deepEqual(f.entries,['u']);a.equal(c.currentRole,'admin');a.equal(c.currentUserUid,'u');
});
