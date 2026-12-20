'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
function part(start,end){const i=source.indexOf(start),j=source.indexOf(end,i+start.length);a.ok(i>=0&&j>i);return source.slice(i,j);}
function fixture(){
 const frames=[],body={},nodes={},focused=[],notes=[];
 const document={body,activeElement:body,getElementById:k=>nodes[k]};
 const c={document,currentUserUid:'a',currentRole:'admin',fbAuth:{currentUser:{uid:'a'}},fbDB:{app:{options:{databaseURL:'fixture'}}},location:{hash:'#/detalle'},_ventaDetActualId:'V1',
  notify:m=>notes.push(m),requestAnimationFrame:fn=>frames.push(fn),_svEsPaginaActiva:p=>c.location.hash==='#/'+p,
  ventaEstaAnulada:()=>false,puedeEditarVentaPermiso:()=>true,ventasList:[{id:'V1',fbKey:'k',conversionId:'first'}],
  fbRef:()=>({}),FB_PATHS:{ventas:'ventas'},fbGet:async()=>({val:()=>({id:'V1',fbKey:'k',conversionId:'other'})})};
 nodes['page-venta']={classList:{contains:()=>c._svEsPaginaActiva('venta')}};
 c.window=c;vm.createContext(c);
 vm.runInContext(part('function svCapturarContextoOperacion()', 'function svDetenerEscuchasModulo')+
  part('function _svCicloVenta(', 'async function _svAnularVentaConvertida')+
  part('function abrirEditorVenta(', 'function _svPrepararDuplicadoVenta'),c);
 function button(name){return nodes[name]={isConnected:true,focus(opts){a.equal(opts.preventScroll,true);document.activeElement=this;focused.push(name);}};}
 return {c,document,nodes,notes,focused,button,flush(){while(frames.length)frames.shift()();}};
}
for(const mode of ['vigente','usuario','base','ruta','ficha','control','permiso']){
 test('Rechazo desde detalle · '+mode,async()=>{
  const f=fixture(),{c,document,button}=f,edit=button('editar');
  c._ventaDetalleActual=c.ventasList[0];
  await c.abrirEditorVenta('k',edit,c._svCicloVenta(c.ventasList[0]).firma);
  a.match(f.notes.at(-1),/cambió/);
  if(mode==='usuario')c.currentUserUid='b';
  if(mode==='base')c.fbDB={};
  if(mode==='ruta')c.location.hash='#/inicio';
  if(mode==='ficha')c._ventaDetActualId='otra';
  if(mode==='control')document.activeElement=button('nuevo');
  if(mode==='permiso')c.puedeEditarVentaPermiso=()=>false;
  f.flush();a.deepEqual(f.focused,mode==='vigente'?['editar']:[]);
 });
}
for(const mode of ['guardada','conflicto','usuario','base','ruta','control','otra edición','confirmación','operador','cambio tardío','nueva operación']){
 test('Salida del guardado · '+mode,()=>{
  const f=fixture(),{c,document,button}=f;
  c.location.hash='#/venta';c._ventaEditandoFbKey='k';c._ventaEditandoOriginal=c.ventasList[0];
  button('vf-numero-preview');button('venta-obs');
  vm.runInContext(part('  var contextoConfirmacionVenta = svCapturarContextoOperacion();','  var fechaElegidaComercial = await window.SVCommercialDocument.dateChoice(\'venta\')'),c);
  Object.assign(c,{procesoPantallaVenta:null,progresoVenta:{finalizar(){}},_ventaCambiarEstadoGuardado(){},fbKeyGuardada:mode==='conflicto'?undefined:'k'});
  if(mode!=='conflicto')c._ventaEditandoFbKey=null;
  if(mode==='usuario')c.currentUserUid='b';
  if(mode==='base')c.fbDB={};
  if(mode==='ruta')c.location.hash='#/inicio';
  if(mode==='control')document.activeElement=button('nuevo');
  if(mode==='otra edición')c._ventaEditandoFbKey='other';
  vm.runInContext(part('    window._ventaGuardadoEnCurso = false;\n    if (procesoPantallaVenta)', '\n  }\n}'),c);
  f.flush();
  if(['confirmación','operador','cambio tardío','nueva operación'].includes(mode)){
   const detail=button('detalle');
   f.nodes['modal-venta-confirmada']={querySelector:()=>detail};
   if(mode==='operador')document.activeElement=button('otro');
   if(mode==='cambio tardío')c._ventaEditandoFbKey='otra';
   if(mode==='nueva operación')c._ventaGuardadoEnCurso=true;
   c.focoEdicionVenta(true);
   a.deepEqual(f.focused,mode==='confirmación'?['vf-numero-preview','detalle']:['vf-numero-preview']);
   return;
  }
  a.deepEqual(f.focused,mode==='guardada'?['vf-numero-preview']:mode==='conflicto'?['venta-obs']:[]);
 });
}
