'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
function fixture(sale){
 const row={fbKey:'a',id:sale?'V-A':'PP-A',estado:'nuevo',clienteFbKey:'c',domicilioFbKey:'s1'};
 const writes=[],closed=[],notes=[],prompts=[];
 const page={classList:{contains:()=>true}},panel={style:{display:'block'}};
 const by=id=>id===(sale?'venta-detalle-view':'ppto-detalle-view')?panel:id===(sale?'page-detalle':'page-presupuesto')?page:null;
 const c={currentRole:'admin',currentUser:'Demo',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  location:{hash:sale?'#/detalle':'#/presupuesto'},document:{getElementById:by,querySelector:()=>page},
  _histDomicilioRaiz:'c',_histDomicilioSeleccionado:'s1',ventasList:[row],pptoData:[row],
  pptoActualId:'a',_ventaDetActualId:'a',_ventaDetalleActual:row,_pptoEliminaciones:new Map(),
  buscarPptoPorRef:k=>c.pptoData.find(p=>p.fbKey===k),FB_PATHS:{presupuestos:'sisventas/presupuestos'},
  tienePermiso:()=>true,notify:m=>notes.push(m),svConfirm:async m=>{prompts.push(m);return true},
  fbRef:(_,path)=>path,fbGet:async()=>({val:()=>structuredClone(row)}),spLeerReclamoParaDesvincular:async()=>null,
  ventaEstaAnulada:()=>false,ventaTieneNotaCreditoActiva:()=>false,
  _ventaMostrarProcesoPantalla:()=>({finalizar(){}}),SisVentas:{carga:{mostrar:()=>()=>{}}},
  volverListaVentas:()=>closed.push('venta'),volverListaPpto:()=>closed.push('pp'),renderPptoTabla(){},
  SVCommercialOwnership:{captureWriteContext:()=>({}),isWriteContext:()=>true,confirmDelete(){},confirmWrite(){},refresh(){},prepare:async()=>({baseline:row})},
  SVFinancialCommands:{deleteSale:async key=>{writes.push(key);return true}},
  SVSaleWriter:{save:async obj=>writes.push(obj.fbKey)},_preservarPresupuestoPorVentaRetirada:async()=>{},
  SVGuardedWrites:{removeRecord:async path=>writes.push(path),save:async path=>{writes.push(path);return row}}};
 c.window=c;
 if(sale){
  row.total=100;c.crypto=require('node:crypto').webcrypto;
  c.SVLaborWrites=require('../js/core/labor-writes').create(c);
  c.SVFinancialCommands.previewSaleDeletion=async({fbKey,...data})=>({ventaKey:fbKey,expectedHash:await c.SVLaborWrites.hash(data),total:data.total,pagos:0,agenda:0,ordenes:0,presupuestos:0});
 }
 const names=['svCapturarContextoOperacion','eliminarVenta','anularVenta','_pptoEliminacionEnCurso','_eliminarPptoConConfirmacion','eliminarPpto','pptoPersistirEliminar','anularPptoDesdeTabla','pptoExtenderAuditoria'];
 names.push('_svVigenciaBajaDetalle');
 load(c,names);
 return {c,row,panel,writes,closed,notes,prompts};
}
for(const name of ['eliminarVenta','anularVenta','eliminarPpto','anularPptoDesdeTabla']){
 const sale=name.endsWith('Venta');
 for(const mode of ['ficha','sede','relectura','cerrar','vigente'])test(name+' durante confirmación · '+mode,async()=>{
  const {c,row,panel,writes,closed,prompts,notes}=fixture(sale);
  c.svConfirm=async m=>{
   prompts.push(m);
   if(mode==='ficha'){
    if(sale){c._ventaDetalleActual={...row,fbKey:'b',id:'V-B'};c._ventaDetActualId='b';}
    else c.pptoActualId='b';
   }
   if(mode==='sede')c._histDomicilioSeleccionado='s2';
   if(mode==='relectura')c[sale?'ventasList':'pptoData']=[{...row,domicilioFbKey:'s2'}];
   if(mode==='cerrar')panel.style.display='none';
   return true;
  };
  await c[name]('a');
  a.equal(prompts.length,1,notes.join(' '));
  a.deepEqual(writes,mode==='vigente'?[sale?'a':'sisventas/presupuestos/a']:[],notes.join(' '));
  if(mode!=='vigente')a.deepEqual(closed,[]);
 });
}
test('Venta eliminada con acuse tardío actualiza la lista sin cerrar otra ficha',async()=>{
 const {c,closed}=fixture(true),acks=[];
 c.SVCommercialOwnership.confirmDelete=(_,key)=>acks.push(key);
 c.SVFinancialCommands.deleteSale=async()=>{c._ventaDetalleActual={fbKey:'b'};return true;};
 await c.eliminarVenta('a');
 a.deepEqual(acks,['a']);a.deepEqual(closed,[]);
});
test('Presupuesto cambiado durante preparación no se anula',async()=>{
 const {c,row,writes}=fixture(false);
 c.SVCommercialOwnership.prepare=async()=>{c.pptoActualId='b';return {baseline:row}};
 await c.anularPptoDesdeTabla('a');
 a.deepEqual(writes,[]);
});
test('Presupuesto cambia de sede en la revalidación previa a eliminar',async()=>{
 const {c}=fixture(false);let allowed;
 c.SVGuardedWrites.removeRecord=async(path,base,current)=>{
  c._histDomicilioSeleccionado='s2';allowed=current();throw Error('revisión');
 };
 await c.eliminarPpto('a');a.equal(allowed,false);
});
test('F5 · rechazo tardío de anulación no se presenta en otra sede',async()=>{
 const {c,notes,closed}=fixture(true);
 c.SVSaleWriter.save=async()=>{c._histDomicilioSeleccionado='otra';throw Error('rechazo de A');};
 await c.anularVenta('a');a.deepEqual(notes,[]);a.deepEqual(closed,[]);
});
