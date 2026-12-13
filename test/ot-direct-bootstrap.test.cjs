'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Boot=require('../js/core/ot-direct-bootstrap.v1');
const Host=require('../js/core/ot-direct-host.v1');
const Reader=require('../js/core/ot-firebase-read.v1');
const Lifecycle=require('../js/modules/ot-lifecycle');
const Session=require('../js/core/stock-clean-ot-session.v1');
function fixture(){
 const app={options:{databaseURL:'https://fixture.invalid/'}};
 const listeners=new Set(),requests=[];
 const user={uid:'actor',getIdTokenResult:async()=>({token:'fixture',claims:{}})};
 const auth={app,currentUser:user,onAuthStateChanged(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
 let marker={ready:true,schema:1,cutId:'cut1'};
 const root={document:new EventTarget(),fbApp:app,fbDB:{app},fbAuth:auth,currentUserUid:user.uid,
  currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},SVStockCleanOTSession:Session,
  SVOTDirectHost:Host,SVOTFirebaseRead:Reader,fbRef:assert.fail,fbUpdate:assert.fail,
  sessionStorage:{getItem:()=>null,setItem:assert.fail,removeItem:assert.fail},crypto:globalThis.crypto,
  async fetch(input,init){
   const url=new URL(input);requests.push(url.pathname);
   assert.equal(url.origin,'https://fixture.invalid');assert.equal(init.method,'GET');
   assert.equal(url.pathname,'/sisventas/config/stockFlow.json');
   return Response.json(marker);
  }};
 root.SVOTLifecycle=Lifecycle.create(root);
 const send=name=>root.document.dispatchEvent(new Event(name));
 const login=()=>send('sisventas:session-ready');
 const enabled=()=>{root.SVOTDirectConfig={enabled:true,databaseURL:app.options.databaseURL,cutId:'cut1'};};
 const boot=Boot.bind(root);
 return {root,boot,requests,enabled,login,send,listeners,user,setMarker:v=>marker=v};
}
test('sin activación explícita ni coincidencia de base no consulta el corte',async()=>{
 const f=fixture();f.login();
 assert.equal(await f.boot.start(),false);
 f.enabled();f.root.SVOTDirectConfig.databaseURL='https://different.invalid/';
 assert.equal(await f.boot.start(),false);
 assert.equal(f.root.SVOTLifecycle.route('return'),'service');
 assert.equal(f.requests.length,0);
});
test('login monta una vez con el corte verificado y al salir retira solo el puente',async()=>{
 const f=fixture();f.enabled();
 assert.equal(Boot.bind(f.root),f.boot);
 f.login();f.login();
 assert.equal(await f.boot.start(),true);
 assert.equal(f.requests.length,1);
 for(const kind of ['delivery','custody','return'])assert.equal(f.root.SVOTLifecycle.route(kind),'direct');
 assert.equal(f.root.SVOTLifecycle.route('close'),'service');
 f.send('sisventas:session-ended');
 assert.equal(f.listeners.size,0);
 assert.throws(()=>f.root.SVOTLifecycle.route('delivery'),{code:'SV_OT_DIRECT_RETIRED'});
 assert.equal(await f.boot.start(),true);
 f.boot.dispose();f.login();assert.equal(f.boot.check(),false);
});
test('marcador ausente, inválido, distinto o incompleto deja el puente sin instalar',async()=>{
 for(const bad of [null,{schema:1,ready:false,cutId:'cut1'},{schema:2,ready:true,cutId:'cut1'},{schema:1,ready:true,cutId:'cut2'}]){
  const f=fixture();f.enabled();f.setMarker(bad);
  assert.equal(await f.boot.start(),false);
  assert.equal(f.root.SVOTLifecycle.route('return'),'service');
  assert.equal(f.listeners.size,0);
 }
});
test('un cambio de identidad o base invalida incluso con el mismo uid y host',async()=>{
 for(const change of [f=>{f.root.fbAuth.currentUser={...f.user};for(const fn of f.listeners)fn(f.root.fbAuth.currentUser);},
  f=>{f.root.fbDB={app:f.root.fbApp};f.send('firebase-ready');},
  f=>{f.root.fbDB={app:f.root.fbApp};f.send('sisventas:ot-opened');},
  f=>f.send('sisventas:role-changed'),f=>f.send('sisventas:session-changed')]){
  const f=fixture();f.enabled();assert.ok(await f.boot.start());change(f);
  assert.throws(()=>f.root.SVOTLifecycle.route('delivery'),{code:'SV_OT_DIRECT_RETIRED'});assert.equal(f.listeners.size,0);
 }
});
test('una respuesta tardía del login anterior no retira el puente del nuevo',async()=>{
 const f=fixture();f.enabled();
 let release,seen;
 const started=new Promise(resolve=>{seen=resolve;});
 const fetch=f.root.fetch;
 f.root.fetch=async()=>{seen();return new Promise(resolve=>{release=resolve;});};
 const first=f.boot.start();await started;
 f.send('sisventas:session-ended');f.root.fetch=fetch;
 assert.equal(await f.boot.start(),true);
 release(Response.json({schema:1,ready:true,cutId:'cut1'}));
 assert.equal(await first,false);assert.equal(f.boot.check(),true);
 assert.equal(f.listeners.size,1);
});
