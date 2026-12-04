'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),{readActiveApp}=require('./helpers/active-app');
const source=readActiveApp().source,block=source.slice(source.indexOf('async function completarOT()'),source.indexOf('function actualizarOT(',source.indexOf('async function completarOT()')));
function setup({linked=true,fail=false}={}){const ot={fbKey:'ot',id:'OT-FICTICIA',estado:'en_progreso',checks:{a:[true]},firmaClienteUrl:'firma',materiales:[{instalada:1}],...(linked?{ventaFbKey:'sale',ventaId:'V-FICTICIA'}:{})},calls=[],notices=[];const context={otData:[ot],otActualId:'ot',otEstaCerrada:o=>o.estado==='completada',normalizarChecklistOT(){},auditarIntegridadOT:()=>({bloqueos:[]}),_firmaGuardando:false,otNotasNormalizadas:()=>[{fotoUrl:'fixture'}],currentUser:'Fixture',currentRole:'tecnico',svFechaLocalISO:()=> '2026-11-01',document:{getElementById:id=>id==='ot-acta-conf'?{value:'conforme'}:id==='ot-acta-firma'?{value:'Nombre ficticio'}:id==='ot-acta-obs'?{value:''}:null},notify:v=>notices.push(v),svCrearProgresoBoton:()=>({actualizar(){},finalizar(){}}),volverListaOT(){},otBadge:()=>'',_svResolverVentaRegistro:()=>null,console};context.window=context;context.fbDB={};context.otCustodiaValidarCierre=()=>({ok:true,conObservaciones:false});context.fbGuardarOT=async draft=>{assert.equal(linked,false);calls.push({kind:'unlinked',draft});};context.SVOTLifecycle={prepare:async(before,options)=>{assert.equal(before.fbKey,'ot');assert.equal(options.kind,'close');return {fixturePrepared:true};},save:async(before,draft,options)=>{assert.equal(options.prepared.fixturePrepared,true);calls.push({kind:options.kind,before:structuredClone(before),draft:structuredClone(draft)});if(fail)throw Error('Denegación ficticia');return {confirmed:true,ot:{...draft,estado:'completada'}};}};vm.createContext(context);vm.runInContext(block,context);return {ot,context,calls,notices};}
test('finalizar OT vinculada usa sólo cierre conjunto y conserva firma y materiales',async()=>{const f=setup(),before=JSON.stringify(f.ot.materiales);await f.context.completarOT();assert.equal(f.calls.length,1);assert.equal(f.calls[0].kind,'close');assert.equal(f.ot.estado,'completada');assert.equal(f.ot.firmaClienteUrl,'firma');assert.equal(JSON.stringify(f.ot.materiales),before);});
test('fallo conjunto no guarda OT ni ejecuta segunda escritura de venta',async()=>{const f=setup({fail:true}),before=JSON.stringify(f.ot);await f.context.completarOT();assert.equal(JSON.stringify(f.ot),before);assert.equal(f.calls.length,1);assert.match(f.notices.at(-1),/Denegación ficticia/);});
test('OT sin venta conserva su circuito de guardado',async()=>{const f=setup({linked:false});await f.context.completarOT();assert.equal(f.calls.length,1);assert.equal(f.calls[0].kind,'unlinked');});
test('una etiqueta local no disimula un cierre con observaciones persistido',()=>{const start=source.indexOf('function otEstadoParaMostrar('),end=source.indexOf('window.otEstadoParaMostrar',start),c={otEstadoNormalizado:o=>o.estado,otEstaCerrada:()=>true,window:{otCustodiaResumen:()=>({controlados:1,sinClasificar:0,conObservaciones:false})}};vm.createContext(c);vm.runInContext(source.slice(start,end),c);assert.equal(c.otEstadoParaMostrar({estado:'con_observaciones',cierreConObservaciones:true,custodiaRendida:true}),'con_observaciones');});

test('manual closure uses only the direct Firebase adapter and never falls back after denial',async()=>{
 for(const fail of [false,true]){
  const f=setup({linked:false}),before=JSON.stringify(f.ot);
  f.context.SVOTFields={ready:()=>true,allowed:(_ot,group)=>group==='cierreManual',save:async(key,group,values,revision)=>{
   assert.equal(key,'ot');assert.equal(group,'cierreManual');assert.equal(revision,0);f.calls.push({kind:group});
   if(fail)throw Error('Denegación directa');
   return {...f.ot,...values};
  }};
  await f.context.completarOT();
  assert.deepEqual(f.calls,[{kind:'cierreManual'}]);
  if(fail){assert.equal(JSON.stringify(f.ot),before);assert.match(f.notices.at(-1),/Denegación directa/);}
  else assert.equal(f.ot.estado,'completada');
 }
});


test('local linked OT adapter stays disabled for real Firebase and regular localhost',()=>{
 const local=require('../js/modules/ot-linked-direct-local');
 const order={fbKey:'ot',ventaFbKey:'sale',materiales:[{productoKey:'p'}]};
 for(const [url,projectId,active] of [
  ['https://example.firebaseio.com/','demo-ot',false],
  ['http://127.0.0.1:9000/?ns=nixa-sisventas','nixa-sisventas',false],
  ['http://example.test:9000/?ns=demo-ot','demo-ot',false],
  ['http://127.0.0.1:9000/?ns=demo-ot','demo-ot',true]
 ]){
  const db={app:{options:{projectId}}};
  const root={fbDB:db},adapter=local.create(root);
  adapter.install({ref:()=>({toString:()=>url})},db);
  assert.equal(adapter.active(order),active);
 }
});
