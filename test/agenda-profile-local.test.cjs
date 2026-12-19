'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app.js').readActiveApp();
const policy=require('../js/core/domain-read-policy');
const client=require('../js/core/permission-index');
const session=require('../js/core/v4/session');
const defaults=vm.runInNewContext(source.match(/var PERMISOS_DEFAULT = \{[\s\S]*?\n\};[\s\S]*?(?=var PERMISOS_ROLES = JSON.parse)/)[0]+'\nPERMISOS_DEFAULT');
const catalog=vm.runInNewContext(source.match(/var TODOS_MODULOS = \[[\s\S]*?\];/)[0]+'\nTODOS_MODULOS');
function setup(role){
 const app={options:{databaseURL:'https://demo.invalid'}};
 const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'u',currentRole:role,
  currentUser:'Demo',fbApp:app,fbAuth:{app,currentUser:{uid:'u'}},fbDB:{app},
  PERMISOS_DEFAULT:defaults,TODOS_MODULOS:catalog,SVDomainReads:policy,AbortController};
 root.window=root;const timers=[];root.setTimeout=(fn,ms)=>{const h=setTimeout(fn,ms);timers.push(h);return h};
 load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','svPuedeLeerDominio']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/access-control'),'utf8'),root);
 const s=session.bind(root);return {root,s,cleanup:()=>{timers.forEach(clearTimeout);s.dispose()}};
}


const {create}=require('../js/core/v4/agenda-controller');
const slot={fecha:'2026-12-15',inicio:'10:00',fin:'11:00'};
function agenda(t,role){
 const {root,s,cleanup}=setup(role);t.after(cleanup);
 root.PERMISOS_ROLES=client.build(defaults);
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/action-permissions'),'utf8'),root);
 const selected={fbKey:'ot',id:'OT-demo',fecha:'2026-12-14',estado:'pendiente',hora:'09:00',duracion:'2 horas',tecnico:'Demo'};
 const counters={reads:0,confirms:0,writes:0};
 const ctx={events:[],selected,counters,root,s};
 Object.assign(root,{
  agGetTodosEventos:()=>ctx.events,otEstaCerrada:()=>false,
  svConfirm:async()=>{counters.confirms++;return false},
  svConsultarDisponibilidadVacaciones:async()=>{ctx.before?.()},periodoVacacionesPara:()=>false,
  SVOTFields:{
   load:async()=>{counters.reads++;return {...selected}},
   current:()=>selected,
   save:async(key,kind,delta,guard)=>{
    guard(selected);assert.equal(kind,'programacion');assert.equal(key,'ot');
    counters.writes++;return {...selected,...delta};
   }
  }
 });
 ctx.api=create({root,session:s,view:{current:()=>true,selected:()=>selected.fbKey}});
 t.after(()=>ctx.api.dispose());return ctx;
}
for(const role of Object.keys(defaults)){
 test('Agenda role, cancellation and single submit '+role,async t=>{
  const {api,selected,counters,events,s}=agenda(t,role);
  assert.equal(api.events(),events);
  const editor=['admin','administrativo'].includes(role);
  assert.equal(s.canWrite(s.capture(),'agenda.reprogramar'),editor);
  events.push({fbKey:'otro',fecha:slot.fecha,hora:'09:00',horaFin:'10:30'});
  if(!editor){
   await assert.rejects(api.reschedule(selected,slot),/AGENDA_DENIED/);
   assert.deepEqual(counters,{reads:0,confirms:0,writes:0});return;
  }
  assert.deepEqual(await api.reschedule(selected,slot),{cancelled:true});
  assert.deepEqual(counters,{reads:1,confirms:1,writes:0});
  events.length=0;
  const results=await Promise.all([api.reschedule(selected,slot),api.reschedule(selected,slot)]);
  assert.deepEqual(results[0],results[1]);assert.equal(results[0].hora,slot.inicio);
  assert.deepEqual(counters,{reads:2,confirms:1,writes:1});
 });
 test('Agenda view only and session retirement '+role,async t=>{
  const {api,root,selected,counters,s}=agenda(t,role);
  root._impersonacionOriginal={uid:'u',usuarioFbKey:'demo'};
  assert.throws(()=>api.events(),/AGENDA_CONTEXT/);
  const view=create({root,session:s,view:{current:()=>true,selected:()=>selected.fbKey}});
  await assert.rejects(view.reschedule(selected,slot),/AGENDA_UNAVAILABLE/);
  assert.deepEqual(counters,{reads:0,confirms:0,writes:0});view.dispose();
 });
}
for(const role of ['admin','administrativo'])test('Agenda revocation before write '+role,async t=>{
 const c=agenda(t,role);
 c.before=()=>{c.root.PERMISOS_ROLES[role].indiceRevision++};
 await assert.rejects(c.api.reschedule(c.selected,slot),/AGENDA_CONTEXT/);
 assert.equal(c.counters.writes,0);
});
