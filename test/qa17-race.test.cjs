'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-expense-lifecycle.fixture.cjs');
const material={tipo:'materiales',descripcion:'Material QA',monto:100.15,fecha:'2026-12-13',estado:'pendiente'};
const create=c=>c._guardarMovimientoVinculadoAtomico('e','m',material,{nuevo:true,clase:'empresa'});
const approve=(c,view)=>c._guardarMovimientoVinculadoAtomico('e','m',view,{estado:true,movCambios:{estado:'aprobado'},gastoCambios:{estado:'pendiente_pago'}});
test('Dos altas sobre un movimiento generan un solo gasto y conservan centavos',async()=>{
 const {c,f,reload}=fixture(),other=reload().context;
 const results=await Promise.allSettled([create(c),create(other)]);
 a.equal(results.filter(r=>r.status==='fulfilled').length,1);
 a.equal(f.commits.length,1);a.equal(Object.values(f.state.sisventas.gastos).length,1);
 a.equal(f.get('sisventas/gastos/solicitud_emp_e_m').monto,100.15);
});
for(const field of ['importe','gasto','responsable','movimiento','revision durante envío'])test('Aprobación rechaza cambio de '+field,async()=>{
 const {c,f}=fixture(),{gastoKey}=await create(c),view=f.get('sisventas/ctaemp/e/m');
 let expected;
 function edit(){
  const g=f.state.sisventas.gastos[gastoKey];
  if(field==='responsable')g.empleadoId='otro';
  else if(field==='movimiento')g.movimientoCtaKey='otro';
  else {g.monto=110.72;if(field!=='gasto')f.state.sisventas.ctaemp.e.m.monto=110.72;}
  expected=structuredClone(f.state.sisventas);
 }
 if(field==='revision durante envío')f.setHook(edit);else edit();
 await a.rejects(approve(c,view),/cambió|revisión|vínculo/);
 a.equal(f.commits.length,1);a.deepEqual(f.state.sisventas,expected);
});
test('Acuse perdido de alta, recuperación por ID y aprobación de un solo gasto',async()=>{
 const {c,f}=fixture(),send=c.fetch;let release;
 const lost=new Promise(r=>{release=r;});
 c.fetch=async(url,options)=>{
  const result=await send(url,options);
  if(url.endsWith('/laboral/escritura')&&result.ok){setImmediate(release);throw Error('Corte');}
  return result;
 };
 const task=create(c);await lost;
 const pending=c.SVLaborWriteRecovery.state();a.equal(pending.status,'unknown');
 a.equal((await c.SVLaborWriteRecovery.check(pending.id)).status,'confirmed');
 const {gastoKey}=await task;
 c.fetch=send;
 a.equal(f.commands.length,1);a.equal(f.commits.length,1);
 a.equal((await approve(c,{...f.get('sisventas/ctaemp/e/m'),fbKey:'m',_fuente:'ctaemp'})).committed,true);
 a.equal(f.get('sisventas/gastos/'+gastoKey).estado,'pendiente_pago');
 a.equal(f.get('sisventas/ctaemp/e/m').estado,'aprobado');
 a.equal(f.commits.length,2);a.equal(Object.keys(f.state.sisventas.gastos).length,1);
});
for(const concurrent of [true,false])test('Corrección de medio, cambio concurrente '+concurrent,async()=>{
 const {c,f,p}=fixture();p.load(['_pagoGastoToken']);
 const pago={monto:100.15,medio:'Efectivo',fecha:material.fecha,ts:Date.now()};
 const {gastoKey}=await c._guardarMovimientoVinculadoAtomico('e','m',{...material,tipo:'adelanto',montoPagado:pago.monto,estado:'pagado',periodoDescuento:'2026-12',medioPago:pago.medio,pagos:{initial:pago}},{nuevo:true,clase:'adelanto'});
 const view=f.get('sisventas/ctaemp/e/m'),g=f.state.sisventas.gastos[gastoKey];
 if(concurrent)g.pagos.initial.medio='Cheque';
 const before=structuredClone(f.state.sisventas);
 const task=c._guardarMovimientoVinculadoAtomico('e','m',view,{clase:'adelanto',corregirMedio:{pago:{...pago,_key:'initial'},medio:'Transferencia'}});
 if(concurrent){
  await a.rejects(task,/requiere revisión/);a.deepEqual(f.state.sisventas,before);a.equal(f.commits.length,1);
 }else{
  a.equal((await task).committed,true);
  for(const row of [f.get('sisventas/ctaemp/e/m'),f.get('sisventas/gastos/'+gastoKey)])a.deepEqual(row.pagos.initial,{...pago,medio:'Transferencia'});
 }
});
test('El vínculo antiguo gastoKey impide el borrado aislado',async()=>{
 const {c,f,p}=fixture();p.load(['eliminarMovEmp']);
 c.tienePermiso=()=>true;c.svConfirm=()=>a.fail('No debe ofrecer borrado separado');
 f.state.sisventas.ctaemp={e:{m:{...material,gastoKey:'g'}}};
 const before=structuredClone(f.state.sisventas);
 a.equal(await c.eliminarMovEmp('m','e'),false);a.deepEqual(f.state.sisventas,before);a.equal(f.commands.length,0);
});
for(const action of ['aprobarComision','rechazarComision'])for(const change of ['importe','sesión','sin cambios'])test(action+' durante confirmación con '+change,async()=>{

 const {createBackend}=require('./helpers/labor-ui-flow.cjs');
 const commission=()=>({tipo:'comision',estado:'pendiente',aprobadoPor:'',aprobadoTs:null,monto:50,pct:5,pctOriginal:5,ajustadoAlTope:false,gananciaBase:1000,fecha:'2026-10-20',ventaId:'V-FICTICIA',ventaFbKey:'v',cliente:'',descripcion:'Comisión ficticia',ts:1000,empleadoNombre:'Persona ficticia',origenCarga:'manual_empleados',cargadaManualmente:true,usuarioCarga:'Titular ficticio'});
 function commissionBackend(initial){const f=createBackend({ventas:{v:{id:'V-FICTICIA',fbKey:'v',comisionHabilitada:true,conIva:false,subtotal:2000,total:2000,costoTotal:1000,items:[{qty:1,punit:2000,costoUnitarioPresupuestado:1000}]}} ,...initial});f.state.sv_permisos={admin:{indiceVersion:2,indiceModulos:{comisiones:true},acciones:{comisiones:{distribuir:true}}}};return f;}
 const f=commissionBackend(),p=f.page(),c=p.context;p.load([action,'svCapturarContextoOperacion']);
 await c._generarComisionVentaAtomica(c.empData.e,commission());
 const mov=f.state.sisventas.ctaemp.e.comision_v_e, prior=f.commands.length;
 let snapshot;
 c.svPrompt=c.svConfirm=()=>{
  if(change==='importe')mov.monto=f.state.sisventas.gastos.gasto_comision_v_e.monto=60;
  if(change==='sesión')c._svOperacionesSesionEpoch=21;
  snapshot=structuredClone(f.state.sisventas);
  return action==='aprobarComision'?true:'Rechazo ficticio';
 };
 await c[action]('comision_v_e','e');a.ok(snapshot);
 if(change==='sin cambios'){
  a.equal(f.commits.length,2,JSON.stringify(p.messages));
  a.equal(f.get('sisventas/ctaemp/e/comision_v_e').estado,action==='aprobarComision'?'aprobado':'rechazado');
 }else{a.equal(f.commands.length,prior);a.deepEqual(f.state.sisventas,snapshot);}
});
