'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
const policy=require('../js/core/domain-read-policy.js');
const {source,index}=require('./helpers/active-app.js').readActiveApp();
test('Procesos y Tareas son dominios distintos de Agenda, sin páginas propias',()=>{
 for(const domain of ['procesos','tareas']){
  assert.deepEqual(policy.domains[domain].modules,[domain,'ordentrabajo']);
  for(const mod of ['agenda','ordentrabajo',domain]){
   assert.equal(policy.allows(domain,'admin',x=>x===mod),mod!=='agenda');
   assert.equal(policy.allows(domain,'visitante',x=>x===mod),false);
  }
  assert.ok(!index.includes('id="page-'+domain+'"'));
 }
 assert.doesNotMatch(source,/sisventas\/tareas\b/);
 assert.match(source,/sisventas\/procesos\/cotizador\/['"]\s*\+ jobId/);
 assert.match(source,/cancelarProgreso = window.fbOnValue\(progresoRef/);
 assert.match(source,/typeof cancelarProgreso === 'function'\) cancelarProgreso\(\)/);
});
test('Sin acceso no se inicia la lectura de Agenda ni el seguimiento del cotizador',async()=>{
 const env={fbDB:{},svPuedeLeerDominio:d=>policy.allows(d,'admin',()=>false),document:{getElementById:()=>({dataset:{}})},tienePermiso:k=>{assert.equal(k,'actualizador.consultar');return false;},currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},notify:()=>{},fbCargarOTs:assert.fail,fbRef:assert.fail,fetch:assert.fail};
 env.window=env;load(env,['svCapturarContextoOperacion','fbCargarAgenda','_svCargaOperacion_ejecutarActualizadorMasivoBiosegur']);
 env.fbCargarAgenda();await env._svCargaOperacion_ejecutarActualizadorMasivoBiosegur();
});
for(const variant of ['ventaId','ventaFbKey','reclamoKey','retirada','cancelada','vigente'])test('Agenda en baja con vista activa y variante '+variant,async()=>{
 let active=true,confirmed=0,commits=0;
 const original={tipo:'interno',descripcion:'Original'};
 if(variant.startsWith('venta')||variant==='reclamoKey')original[variant]='referencia';
 const env={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},AG_DATA:[{...original,fbKey:'event'}],_svAgendaVista:{context:()=>active},_agEstadoLectura:'ready',
 svConfirm:async()=>{confirmed++;if(variant==='retirada')active=false;return variant!=='cancelada';},notify:()=>{},_hide:()=>{},fbRef:(_,p)=>p,fbGet:async()=>({}),fbRunTransaction:async(path,fn)=>{assert.equal(path,'sisventas/agenda/event');const committed=fn({...original})===null;if(committed)commits++;return {committed};}};
 env.window=env;vm.runInNewContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),env);load(env,['agEliminarEvento']);
 await env.agEliminarEvento('event');assert.equal(confirmed,1);assert.equal(commits,variant==='vigente'?1:0);
});
