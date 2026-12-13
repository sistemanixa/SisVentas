'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 const callbacks={},notes=[],store=new Map(),calls=[],timers=[];
 const api={getMessaging:()=>({}),getToken:async()=>'device-test',onMessage:(_,fn)=>{api.listener=fn;return ()=>{api.closed=true}}};
 const user=uid=>({uid,getIdToken:async()=>'fixture'});
 const root={console,URLSearchParams,location:{search:'?push_preview=1'},setTimeout:fn=>timers.push(fn),
 navigator:{userAgent:'mock',serviceWorker:{addEventListener(){},register:async()=>({active:true})}},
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
 assert.equal(f.push.state().enabled,false);assert.deepEqual(f.notes,['uno']);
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
