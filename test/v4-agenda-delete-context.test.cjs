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
