'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function screen(){
 const p={id:'P1',fbKey:'p',estado:'aceptado',total:100,items:[]},button={disabled:true,isConnected:true};
 const prompts=[],calls=[],notes=[],opened=[];
 const c={APROBACION_CONFIG:{},buscarPptoPorRef:()=>p,pptoActualId:'p',currentRole:'admin',currentUser:'A',currentUserUid:'a',fbAuth:{currentUser:{uid:'a'}},fbDB:{},
  document:{querySelector:()=>button},tienePermiso:()=>true,pptoEstaVencidoParaActualizar:()=>false,svValidarSalidaComercial:()=>true,
  svConfirm:()=>new Promise(done=>prompts.push(done)),notify:m=>notes.push(m),validarProductosActivosDocumento:()=>true,
  svFechaLocalISO:()=>'2026-12-17',pptoDatosParaVenta:()=>p,_ventaResolverIdentidadEmpleado:()=>({}),ventaComisionadoSecundarioIdentidad:()=>({}),
  SVCommercialOwnership:{author:()=>'A'},SVCommercialApproval:{stamp:()=>null},ventaPorcentajeDescuentoEfectivo:()=>0,ventaEsSinCargo:()=>false,
  _convertirPresupuestoEnVentaAtomico:async p=>{calls.push(p.fbKey);return {ventaFbKey:'ppto_p',venta:{id:'V1'}};},
  svNavegarDirecto:(_,fn)=>fn(),verDetalleVenta:id=>opened.push(id)};
 c.window=c;load(c,['svCapturarContextoOperacion','pptoAccionPermitidaParaRol','pptoAccion']);
 return {p,c,button,prompts,calls,notes,opened,start:()=>c.pptoAccion('convertir_venta')};
}
for(const change of [f=>f.c.fbDB={},f=>f.c.currentRole='otro',f=>f.c.pptoActualId='otro',f=>f.p.total++,f=>f.c.tienePermiso=()=>false,f=>f.c.pptoEstaVencidoParaActualizar=()=>true]){
 test('descarta confirmación obsoleta '+change,async()=>{
  const f=screen(),pending=f.start();change(f);f.prompts[0](true);await pending;
  a.deepEqual(f.calls,[]);a.deepEqual(f.opened,[]);
 });
}
test('un gesto concurrente no encola otra confirmación y conserva el botón previo',async()=>{
 const f=screen(),first=f.start(),second=f.start();a.equal(f.prompts.length,1);f.prompts[0](true);
 await Promise.all([first,second]);a.deepEqual(f.calls,['p']);a.deepEqual(f.opened,['ppto_p']);a.equal(f.button.disabled,true);
});
