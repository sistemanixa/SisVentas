'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){const listeners=[],attempts=[],storage=new Map(),warnings=[];let email='a@example.invalid';const local={n:{estado:'leida',updatedAt:'2026-10-18T10:00:00Z'}};storage.set('sv_notif_state_v3_a_example_invalid',JSON.stringify(local));const c={console:{warn:(...x)=>warnings.push(x),error(){}},Date,Promise,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},document:{documentElement:{},getElementById:()=>null,querySelector:()=>null,addEventListener(){}},MutationObserver:function(){this.observe=()=>{};},setTimeout:()=>0,clearTimeout(){},addEventListener(){},fbDB:{},fbAuth:{currentUser:{uid:'A',email}},fbRef:(_,p)=>p,fbOnValue:(path,next,error)=>{listeners.push({path,next,error});return()=>{};},fbUpdate:()=>assert.fail('No repetir escrituras optimistas'),fbRunTransaction:(path,updater,options)=>new Promise((resolve,reject)=>attempts.push({path,updater,options,resolve,reject})),obtenerContextoSesionSisVentas:()=>({usuario:'Demo',email,rol:'admin'})};c.window=c;vm.runInNewContext(fs.readFileSync('js/modules/notifications.js','utf8'),c);return {c,listeners,attempts,storage,warnings,local,switch(){email='b@example.invalid';c.fbAuth.currentUser={uid:'B',email};}};}
test('rollback y snapshots repetidos no reenvían indefinidamente el mismo estado local',async()=>{const f=fixture();f.c.iniciarSyncNotificaciones();f.listeners[0].next({val:()=>({})});assert.equal(f.attempts.length,1);f.attempts[0].reject(Error('Permiso ficticio denegado'));await Promise.resolve();for(let i=0;i<20;i++)f.listeners[0].next({val:()=>({})});assert.equal(f.attempts.length,1);assert.equal(f.warnings.length,1);assert.equal(f.attempts[0].options.applyLocally,false);});
test('la migración de preferencias no sobrescribe una decisión concurrente más reciente',()=>{const f=fixture();f.c.iniciarSyncNotificaciones();f.listeners[0].next({val:()=>({})});const newer={n:{estado:'resuelta',updatedAt:'2026-10-18T11:00:00Z'}};assert.equal(f.attempts[0].updater(newer),undefined);assert.equal(newer.n.estado,'resuelta');const missing=f.attempts[0].updater({other:{estado:'leida'}});assert.equal(missing.n.estado,'leida');assert.equal(missing.other.estado,'leida');});
test('cambiar de cuenta descarta tanto la respuesta anterior como un reintento transaccional',()=>{const f=fixture();f.c.iniciarSyncNotificaciones();f.listeners[0].next({val:()=>({})});f.switch();f.c.detenerSyncNotificaciones();f.c.iniciarSyncNotificaciones();f.listeners[0].next({val:()=>({private:'A'})});assert.equal(f.attempts[0].updater({}),undefined);assert.equal(f.attempts.length,1);const saved=JSON.parse(f.storage.get('sv_notif_state_v3_b_example_invalid')||'{}');assert.equal(saved.private,undefined);});
test('una cancelación síncrona no deja una suscripción muerta que impida reintentar',()=>{const f=fixture();let calls=0;f.c.fbOnValue=(_,next,error)=>{calls++;if(calls===1)error(Error('Cancelación ficticia'));return()=>{};};f.c.iniciarSyncNotificaciones();f.c.iniciarSyncNotificaciones();assert.equal(calls,2);});
for(const change of ['actor','base','permiso','cancelar','actualizacion'])test('limpieza pendiente no escribe tras '+change,async()=>{
 const f=fixture(),c=f.c,writes=[];
 c.todasNotifs=[{id:'aviso'}];c.fbUpdate=async(...args)=>writes.push(args);
 c.PERMISOS_ROLES={admin:{indiceRevision:1}};
 c.svConfirm=async()=>{
  if(change==='actor')f.switch();
  if(change==='base')c.fbDB={};
  if(change==='permiso')c.PERMISOS_ROLES.admin.indiceRevision++;
  if(change==='actualizacion')c.todasNotifs=[];
  return change!=='cancelar';
 };
 const before=[...f.storage];
 await c.limpiarTodasNotificaciones();
 assert.deepEqual(writes,[]);assert.deepEqual([...f.storage],before);
});
test('misma cuenta en nueva base reemplaza suscripción sin migrar la anterior',()=>{
 const f=fixture();f.c.iniciarSyncNotificaciones();f.c.fbDB={};f.c.iniciarSyncNotificaciones();f.c.iniciarSyncNotificaciones();
 assert.equal(f.listeners.length,2);
 f.listeners[0].next({val:()=>({})});assert.equal(f.attempts.length,0);
});
test('doble limpieza confirma una vez y no acusa éxito bajo otra cuenta',async()=>{
 const f=fixture(),c=f.c;let confirms=0,writes=0;const notes=[];
 c.todasNotifs=[{id:'uno'},{id:'dos'}];c.notify=m=>notes.push(m);
 c.svConfirm=async()=>{confirms++;return true;};c.fbUpdate=async()=>{writes++;f.switch();};
 await Promise.all([c.limpiarTodasNotificaciones(),c.limpiarTodasNotificaciones()]);
 assert.equal(confirms,1);assert.equal(writes,1);assert.deepEqual(notes,[]);
});
test('marcar visibles agrupa una sola vez, omite las leídas y permite reintentar el rechazo',async()=>{
 const {c,storage}=fixture(),writes=[],notes=[];
 c.notify=m=>notes.push(m);
 c.todasNotifs=[{id:'a'},{id:'b'},{id:'n'}];
 c.fbUpdate=async(_,patch)=>{writes.push(Object.keys(patch));if(writes.length===1)throw Error('rechazo');};
 const before=[...storage];
 await Promise.all([c.marcarTodasLeidas(),c.marcarTodasLeidas()]);
 assert.deepEqual([...storage],before);assert.match(notes[0],/No se pudo/);
 await c.marcarTodasLeidas();await c.marcarTodasLeidas();
 assert.deepEqual(writes,[['a','b'],['a','b']]);
});
test('dos bases del mismo titular no migran preferencias entre sí',()=>{
 const {c,listeners,attempts}=fixture();
 for(const base of ['uno','dos']){
  c.fbDB={app:{options:{databaseURL:'https://'+base+'.invalid'}}};
  c.iniciarSyncNotificaciones();
  listeners.at(-1).next({val:()=>base==='uno'?{primera:{estado:'leida'}}:{}});
 }
 assert.equal(attempts.length,0);
});
test('error retira transacción y evento previo antes del reintento explícito',()=>{
 const {c,listeners,attempts}=fixture();
 c.iniciarSyncNotificaciones();listeners[0].next({val:()=>({})});
 listeners[0].error(Error('denegado'));
 assert.equal(attempts[0].updater({}),undefined);
 listeners[0].next({val:()=>assert.fail('evento de escucha cancelada')});
 c.iniciarSyncNotificaciones();assert.equal(listeners.length,2);
});
