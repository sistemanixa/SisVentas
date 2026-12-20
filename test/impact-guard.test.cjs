const {test}=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs'),financial=require('../js/core/financial-commands');
function setup(detail,claim,mode){
 const row={id:'V-DEMO',fbKey:'s',total:100,...(claim?{reclamoKey:'r'}:{})},list=[row],snap=structuredClone(list),calls=[],notes=[],questions=[],routes=[],panel={style:{display:detail?'block':'none'}};
 let overlay,approve=false;
 const c={ventasList:list,_ventaDetalleActual:detail?row:null,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},location:{hash:'#/detalle'},crypto:require('crypto').webcrypto,
 document:{getElementById:id=>id==='venta-detalle-view'?panel:id==='venta-proceso-pantalla'?overlay:null,createElement:()=>({style:{},setAttribute(){},querySelector(){return null}}),body:{appendChild(n){overlay=n;n.parentNode=this},removeChild(){overlay=null}}},
 notify:x=>notes.push(x),showPage:x=>routes.push(x),tienePermiso:k=>k==='ventas.eliminar',svCapturarContextoOperacion:()=>()=>true,ventaTieneNotaCreditoActiva:()=>false,svConfirm:async msg=>{questions.push(msg);return approve},
 fbRef:(_,p)=>p,fbGet:async p=>({val:()=>p==='sisventas/ventas/s'?structuredClone(row):p==='sisventas/reclamos/r'?{id:'R',ventaKey:'s'}:null}),
 SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},SVServiceAuth:{headers:async h=>h},
 fetch:async(url,init)=>{calls.push('preview');a.equal(url,'https://demo.invalid/comerciales/ventas/eliminacion/impacto');const data=JSON.parse(init.body);
 return {ok:mode!==404,status:mode===404?404:200,json:async()=>({ok:true,impact:{...data,total:100,pagos:0,agenda:0,ordenes:0,presupuestos:1,...(mode==='stale'?{expectedHash:'0'.repeat(64)}:{})}})}}
 };
 c.window=c;c.SVLaborWrites=require('../js/core/labor-writes').create(c);
 c.SVFinancialCommands={previewSaleDeletion:financial.create(c).previewSaleDeletion,deleteSale:async()=>{calls.push('deleteSale');return false},detachClaimChild:async()=>{calls.push('detachClaimChild');return false}};
 load(c,['svCapturarContextoOperacion','eliminarVenta','previsualizarEliminacionVenta','_svVigenciaBajaDetalle','spLeerReclamoParaDesvincular','_ventaMostrarProcesoPantalla']);
 const intact=()=>{a.deepEqual(list,snap);a.equal(c.ventasList,list);a.deepEqual(routes,[]);a.ok(!overlay);a.ok(!c._ventasEliminacionEnCurso.s);a.equal(panel.style.display,detail?'block':'none');a.ok(!notes.some(x=>/venta eliminada|quedó eliminada/i.test(x)))};
 return {c,calls,questions,notes,intact,accept(){approve=true}};
}
for(const detail of [false,true])for(const claim of [false,true]){
 const label=(detail?'detalle':'lista')+(claim?' reclamo':' normal');
 for(const mode of [404,'stale','ok'])test(label+' consulta '+mode,async()=>{
  const f=setup(detail,claim,mode);
  await Promise.all([f.c.previsualizarEliminacionVenta('s'),f.c.previsualizarEliminacionVenta('s')]);f.intact();
  a.deepEqual(f.calls,claim?[]:['preview']);
  if(claim)a.match(f.notes[0],/reclamo de origen/);
  else if(mode==='ok')a.match(f.questions[0],/Total registrado: 100/);
  else {a.equal(f.questions.length,0);a.match(f.notes[0],/No se eliminó/)}
  await f.c.previsualizarEliminacionVenta('s');f.intact();a.equal(f.calls.length,claim?0:2);
 });
 test(label+' cancelar y volver a abrir',async()=>{const f=setup(detail,claim,'ok');await f.c.eliminarVenta('s');f.intact();a.equal(f.questions.length,1);a.deepEqual(f.calls,claim?[]:['preview']);await f.c.eliminarVenta('s');a.equal(f.questions.length,2);f.intact()});
 for(const mode of [404,'stale'])test(label+' confirmar tras consulta '+mode,async t=>{
  const f=setup(detail,claim,mode);await f.c.previsualizarEliminacionVenta('s');f.accept();await f.c.eliminarVenta('s');f.intact();
  t.diagnostic(JSON.stringify({calls:f.calls,notes:f.notes}));a.deepEqual(f.calls,claim?['detachClaimChild']:['preview','preview']);a.equal(f.questions.length,claim?1:0);
 });
}
for(const change of ['importe','revisión','actor','base','permiso','vigente'])test('al aceptar revalida '+change,async()=>{
 const f=setup(true,false,'ok'),c=f.c;
 let reads=0;
 const get=c.fbGet;
 c.fbGet=async path=>{
  const row=(await get(path)).val();
  if(++reads===2){
   if(change==='importe')row.total++;
   if(change==='revisión')row._svReadRevision=3;
   if(change==='actor')c.fbAuth.currentUser={uid:'u'};
   if(change==='base')c.fbDB={};
   if(change==='permiso')c.tienePermiso=()=>false;
  }
  return {val:()=>row};
 };
 f.accept();await c.eliminarVenta('s');f.intact();
 a.equal(reads,2);a.equal(f.questions.length,1);
 a.match(f.questions[0],/Total registrado: 100[\s\S]*Presupuestos vinculados: 1/);
 a.deepEqual(f.calls,change==='vigente'?['preview','deleteSale']:['preview']);
 if(['importe','revisión'].includes(change))a.match(f.notes[0],/cambió/);
});
