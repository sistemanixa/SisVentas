'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const calls=[],doc={fbKey:'event',tipo:'interno',descripcion:'Original'};
 let answer;
 const prompt=new Promise(r=>{answer=r;});
 const env={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},AG_DATA:[doc],
 svConfirm:()=>{calls.push('confirm');return prompt;},notify:()=>{},_hide:()=>{},fbRef:(_,p)=>p,fbGet:async()=>({}),fbRunTransaction:async(path,fn)=>{calls.push(path);return {committed:fn({tipo:'interno',descripcion:'Original'})===null};}};
 env.window=env;require('node:vm').runInNewContext(require('node:fs').readFileSync('js/core/guarded-writes.js','utf8'),env);load(env,['agEliminarEvento']);return {env,calls,answer};
}
for(const [name,change] of Object.entries({
 base:c=>c.fbDB={},user:c=>c.fbAuth.currentUser={uid:'u'},role:c=>c.currentRole='otro',
 revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,epoch:c=>c._svOperacionesSesionEpoch=2,
 source:c=>c.AG_DATA[0].descripcion='Cambio',removed:c=>c.AG_DATA=[]
}))test('Agenda no elimina tras cambiar '+name,async()=>{
 const {env,calls,answer}=fixture(),pending=env.agEliminarEvento('event');
 change(env);answer(true);await pending;assert.deepEqual(calls,['confirm']);
});
test('Agenda doble confirmación mantiene un único envío autorizado',async()=>{
 const {env,calls,answer}=fixture(),first=env.agEliminarEvento('event'),second=env.agEliminarEvento('event');
 answer(true);await Promise.all([first,second]);assert.deepEqual(calls,['confirm','sisventas/agenda/event']);
});
test('Agenda rechaza rutas ajenas antes de confirmar',async()=>{
 const {env,calls,answer}=fixture();answer(true);await env.agEliminarEvento('event/pago');assert.deepEqual(calls,[]);
});

for(const target of [null,{tipo:'interno',descripcion:'Modificado'},{tipo:'interno',descripcion:'Original',ventaFbKey:'s'}]){
 test('transacción no elimina una fuente ausente, modificada o vinculada '+JSON.stringify(target),async()=>{
  const {env,answer}=fixture();let sent=0,notice;
  env.notify=text=>notice=text;
  env.fbRunTransaction=async(_,fn)=>{sent++;assert.equal(fn(target),undefined);return {committed:false};};
  answer(true);await env.agEliminarEvento('event');
  assert.equal(sent,1);assert.notEqual(notice,'Evento eliminado');
 });
}
test('sin original de Agenda no hay borrado alternativo',async()=>{
 const {env,calls,answer}=fixture();env.AG_DATA=[];env.fbRemove=()=>calls.push('direct');
 answer(true);await env.agEliminarEvento('event');assert.deepEqual(calls,[]);
});
for(const mode of ['current','stale','changed','cancel','lost'])test('Agenda con caché fría '+mode,async()=>{
 const {env,answer}=fixture();
 let held=false,released=0,reads=0,tx=0,deleted=0;
 const row={tipo:'interno',descripcion:'Original'};
 env.setTimeout=setTimeout;env.clearTimeout=clearTimeout;
 env.fbGet=async()=>{reads++;return{val:()=>row}};
 env.fbOnValue=(path,next,error)=>{
  held=true;
  if(mode==='cancel')error(Error('Sin acceso'));
  else{if(mode==='changed')env.currentUserUid='otro';next({val:()=>row});}
  return ()=>{held=false;released++};
 };
 env.fbRunTransaction=async(path,apply)=>{
  tx++;const first=apply(held?row:null);
  if(first===undefined)return {committed:false};
  if(mode==='stale')return {committed:apply({...row,descripcion:'Nuevo'})===null};
  if(first===null)deleted++;
  if(mode==='lost')throw Error('Sin acuse');
  return {committed:true};
 };
 answer(true);await env.agEliminarEvento('event');
 assert.equal(held,false);assert.equal(released,1);assert.equal(reads,0);
 assert.equal(tx,['changed','cancel'].includes(mode)?0:1);
 assert.equal(deleted,['current','lost'].includes(mode)?1:0);
 assert.equal(env._svAgendaDeleteBusy,false);
});
