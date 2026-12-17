'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 const callbacks={},notes=[],store=new Map(),calls=[],timers=[];
 const api={getMessaging:()=>({}),getToken:async()=>'device-test',onMessage:(_,fn)=>{api.listener=fn;return ()=>{api.closed=true}}};
 const user=uid=>({uid,getIdToken:async()=>'fixture'});
 const root={console,URLSearchParams,location:{search:'?push_preview=1'},setTimeout:fn=>timers.push(fn),
 navigator:{userAgent:'mock',serviceWorker:{addEventListener(k,fn){callbacks.worker=fn},register:async()=>({active:true})}},
 localStorage:{getItem:key=>store.get(key),setItem:(key,v)=>store.set(key,v)},sessionStorage:{getItem:()=>null},
 Notification:{permission:'granted'},isSecureContext:true,fbApp:{},fbAuth:{currentUser:user('a')},
 notify:x=>notes.push(x),currentUserUid:'a',document:{readyState:'loading',getElementById:()=>null,addEventListener:(k,f)=>callbacks[k]=f,dispatchEvent(){},querySelector:()=>null},
 CustomEvent:class{},api,fetch:async url=>{calls.push(url.split('/').at(-1));return {ok:true,json:async()=>({vapidPublicKey:'test'})}}};
 root.window=root;
 const source=fs.readFileSync('js/modules/push-notifications.js','utf8').replace("import('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js')","Promise.resolve(global.api)");
 vm.runInNewContext(source,root);
 return {root,push:root.SisVentasPush,api,calls,notes,callbacks,timers,switchUser(){root.fbAuth.currentUser=user('b');root.currentUserUid='b';}};
}
test('V4-43 cambiar cuenta no hereda la opción ni muestra notificaciones anteriores',async()=>{
 const f=fixture();await f.push.activate();assert.equal(f.push.state().enabled,true);
 f.api.listener({notification:{body:'uno'}});f.switchUser();f.api.listener({notification:{body:'otro'}});
 assert.equal(f.push.state().enabled,false);assert.deepEqual(f.notes,['Nueva notificación']);
});
test('V4-43 revocar retira el receptor incluso si la desvinculación demora',async()=>{
 const f=fixture();await f.push.activate();const done=f.push.deactivate();f.api.listener({notification:{body:'después'}});
 assert.equal(f.push.state().enabled,false);assert.equal(f.api.closed,true);await done;
 assert.deepEqual(f.notes,[]);assert.equal(f.calls.at(-1),'desregistrarDispositivoPush');
});
test('V4-43 un registro interrumpido no se transfiere a otra cuenta',async()=>{
 const f=fixture();let release;
 f.api.getToken=()=>new Promise(resolve=>release=resolve);
 const p=f.push.activate();await new Promise(setImmediate);f.switchUser();release('fixture');
 await assert.rejects(p,/sesión/);assert.deepEqual(f.calls,['configuracionPush']);assert.equal(f.push.state().enabled,false);
});
test('V4-43 un cambio mientras se prepara la solicitud no la envía',async()=>{
 const f=fixture();let release;f.root.fbAuth.currentUser.getIdToken=()=>new Promise(r=>release=r);
 const p=f.push.activate();f.switchUser();release('fixture');await assert.rejects(p,/sesión/);assert.deepEqual(f.calls,[]);
});

test('V4-43 una apertura demorada de OT o reclamo caduca al cambiar usuario',()=>{
 const f=fixture(),opened=[];let tick,cleared=false;
 Object.assign(f.root,{setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{cleared=true},SP_DATA:{c:{}},spAbrirModal:id=>opened.push(id),verOT:id=>opened.push(id)});
 f.push.openDestination({type:'ot',entityId:'a'});f.push.openDestination({type:'reclamo',entityId:'c'});
 assert.equal(typeof tick,'function');assert.ok(f.timers.length);
 f.switchUser();tick();f.timers.forEach(fn=>fn());assert.deepEqual(opened,[]);assert.equal(cleared,true);
 f.push.openDestination({type:'ot',entityId:'b'});f.timers.at(-1)();assert.deepEqual(opened,['b']);
});

for(const field of ['fbDB','currentRole','_svOperacionesSesionEpoch','currentUserUid']){
 test('V4-43 cancela registro al variar '+field,async()=>{
  const f=fixture();let finish;
  f.api.getToken=()=>new Promise(r=>finish=r);
  const pending=f.push.activate();await new Promise(setImmediate);
  f.root[field]=field==='fbDB'?{}:'changed';finish('demo');
  await assert.rejects(pending,/sesión/);assert.deepEqual(f.calls,['configuracionPush']);
 });
}
test('V4-43 revocación en curso no desvincula otra cuenta',async()=>{
 const f=fixture();await f.push.activate();let finish;
 f.api.getToken=()=>new Promise(r=>finish=r);
 const p=f.push.deactivate();await new Promise(setImmediate);f.switchUser();finish('demo');
 await assert.rejects(p,/sesión/);assert.ok(!f.calls.includes('desregistrarDispositivoPush'));
});
test('V4-43 receptor reemplazado y contenido sin destinatario reservado',async()=>{
 const f=fixture();await f.push.activate();const old=f.api.listener;
 f.switchUser();await f.push.activate();assert.notEqual(old,f.api.listener);
 old({notification:{body:'anterior'}});
 f.api.listener({data:{body:'privado',entityId:'anterior'}});
 assert.deepEqual(f.notes,['Nueva notificación']);
});
test('V4-43 sesión retirada no revoca preferencia del usuario entrante',async()=>{
 const f=fixture();await f.push.activate();f.switchUser();await f.push.activate();
 f.root.fbAuth.currentUser={uid:'a',getIdToken:async()=>'demo'};f.root.currentUserUid='a';
 f.callbacks['sisventas:session-ended']();await new Promise(setImmediate);
 assert.ok(!f.calls.includes('desregistrarDispositivoPush'));
});
test('V4-43 preferencias separadas por base y desactivación doble',async()=>{
 const f=fixture();const options={databaseURL:'demo-a'};f.root.fbDB={app:{options}};
 await f.push.activate();options.databaseURL='demo-b';assert.equal(f.push.state().enabled,false);
 options.databaseURL='demo-a';await Promise.all([f.push.deactivate(),f.push.deactivate()]);
 assert.equal(f.calls.filter(k=>k==='desregistrarDispositivoPush').length,1);
});
test('V4-43 un destino de aviso antiguo no abre documentos',async()=>{
 const f=fixture(),opened=[];await f.push.activate();f.root.verOT=id=>opened.push(id);
 f.callbacks.worker({data:{type:'SISVENTAS_PUSH_OPEN',data:{type:'ot',entityId:'vieja'}}});
 f.timers.forEach(fn=>fn());assert.deepEqual(opened,[]);
});
test('V4-43 botón anterior no actúa en la sesión entrante',async()=>{
 const f=fixture();let click,element;
 const button={classList:{toggle(){}},addEventListener(_,fn){click=fn}};
 Object.assign(f.root.document,{getElementById:id=>id==='sv-push-settings'?element:null,
 body:{appendChild(el){element=el}},createElement:()=>({style:{},addEventListener(){},querySelector:()=>button})});
 f.push.openSettings();f.switchUser();await click();assert.deepEqual(f.calls,[]);
});
for(const revoke of [true,false])test('V4-43 respuesta tardía '+(revoke?'de baja':'de alta')+' no toca cuenta siguiente',async()=>{
 const f=fixture();if(revoke)await f.push.activate();
 const fetch=f.root.fetch;let finish;
 const operation=revoke?'desregistrarDispositivoPush':'registrarDispositivoPush';
 f.root.fetch=async url=>{
   const response=await fetch(url);
   if(url.endsWith('/'+operation))await new Promise(r=>finish=r);
   return response;
 };
 const pending=revoke?f.push.deactivate():f.push.activate();
 await new Promise(setImmediate);assert.equal(typeof finish,'function');
 f.switchUser();f.root.fetch=fetch;await f.push.activate();
 const current=f.api.listener;finish();await assert.rejects(pending,/sesión/);
 assert.equal(f.push.state().enabled,true);assert.equal(f.api.listener,current);
 assert.equal(f.calls.filter(k=>k===operation).length,revoke?1:2);
 assert.deepEqual(f.notes,[]);
});
for(const event of ['role-changed','permissions-changed','database-changed','session-changed']){
 test('V4-43 retirar receptor y avisos visibles al recibir '+event,async()=>{
  const f=fixture();let closed=0;
  f.root.navigator.serviceWorker.register=async()=>({active:true,getNotifications:async()=>[{close(){closed++}}]});
  await f.push.activate();const old=f.api.listener;
  f.callbacks['sisventas:'+event]();await new Promise(setImmediate);
  assert.equal(closed,1);assert.equal(f.api.closed,true);
  old({data:{body:'anterior'}});assert.deepEqual(f.notes,[]);
 });
}
test('V4-43 baja por cierre de cuenta aún vigente conserva preferencia local',async()=>{
 const f=fixture();await f.push.activate();f.callbacks['sisventas:session-ended']();await new Promise(setImmediate);
 assert.equal(f.calls.at(-1),'desregistrarDispositivoPush');assert.equal(f.api.closed,true);
 assert.equal(f.push.state().enabled,true);
});
test('V4-43 limpia parámetros heredados sin navegar',()=>{
 const f=fixture(),replaced=[];f.root.location={search:'?pushType=ot&pushId=anterior&x=1',pathname:'/index.html',hash:'#test'};
 f.root.history={replaceState:(_a,_b,url)=>replaced.push(url)};
 f.callbacks['sisventas:session-ready']();
 assert.deepEqual(replaced,['/index.html?x=1#test']);assert.deepEqual(f.timers,[]);
});
