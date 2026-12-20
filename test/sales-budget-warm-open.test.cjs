'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const entry=source.split('\n').filter(s=>s.includes('_svPrepararVistaModulo(id, 30,')&&/volverListaVentas|renderPptoTabla/.test(s)).join('\n');
function setup(id){
 const calls=[],frames=[],timers=[];
 const c={id,currentRole:'admin',currentUserUid:'local',fbAuth:{currentUser:{uid:'local'}},fbDB:{},aperturaDirecta:false,
  queueMicrotask,requestAnimationFrame:f=>frames.push(f),setTimeout:(f,n)=>timers.push(n),
  document:{dispatchEvent:e=>calls.push(e.detail.page)},CustomEvent:class{constructor(_,o){this.detail=o.detail}},
  _svEsPaginaActiva:()=>true,permisoModulo:()=>true,SVDataReadiness:{statusFor:()=>({ready:true,errors:[]})},
  volverListaVentas:()=>calls.push('ventas'),renderMetricasVentas:()=>calls.push('metricas'),renderPptoTabla:()=>calls.push('pp')};
 c.window=c;vm.createContext(c);
 for(const name of ['svCapturarContextoOperacion','_svPrepararVistaModulo']){
  const i=source.indexOf('function '+name+'(');vm.runInContext(source.slice(i,source.indexOf('\n}',i)+2),c);
 }
 return {c,calls,frames,timers,open:()=>vm.runInContext(entry,c)};
}
test('Ventas y Presupuestos listos preparan después de la navegación sin temporizador',async()=>{
 for(const id of ['detalle','presupuesto']){
  const x=setup(id);x.open();assert.deepEqual(x.calls,[]);await Promise.resolve();
  assert.deepEqual(x.timers,[]);assert.deepEqual(x.calls,id==='detalle'?['ventas','metricas']:['pp']);
  assert.equal(x.frames.length,1);x.frames[0]();assert.equal(x.calls.at(-1),id);
 }
});
test('Se respetan carga pendiente y cambio de sesión o ruta antes del aviso',async()=>{
 const cold=setup('presupuesto');cold.open();cold.c.SVDataReadiness.statusFor=()=>({ready:false});await Promise.resolve();
 assert.deepEqual(cold.calls,[]);assert.deepEqual(cold.timers,[30]);
 const stale=setup('detalle');stale.open();stale.c.fbDB={};await Promise.resolve();assert.deepEqual(stale.calls,[]);assert.deepEqual(stale.timers,[]);
 const moved=setup('detalle');moved.open();await Promise.resolve();moved.c._svSolicitudFichaRevision=2;moved.frames[0]();assert.deepEqual(moved.calls,['ventas','metricas']);
});
