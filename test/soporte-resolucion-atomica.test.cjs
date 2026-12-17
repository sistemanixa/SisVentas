'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const Writer=require('../js/core/sale-writer.v1.js'),Costs=require('../js/core/sale-costs.v1.js');
async function fixture(){
 const sale={id:'SP-FICTICIA',fecha:'2026-11-24',clienteFbKey:'c',cliente:'Persona ficticia',responsableUid:'u',subtotal:100,iva:0,total:100,estadoPago:'pendiente_pago',pagos:[],totalPagado:0,comisionados:['original'],audit:[],items:[{cod:'VISITA',qty:1,punit:100,sub:100,disc:0,costoUnitarioCompra:50}]};
 const claim={clienteFbKey:'c',ventaFbKey:'v',otKey:'ot',estado:'ot_activa',historial:[{texto:'Nota original',ts:1}]};
 const ot={id:'OT-FICTICIA',clienteFbKey:'c',ventaFbKey:'v',estado:'cerrada',materiales:[]};
 const b=await createCoordinatedBackend({ventas:{v:sale},reclamos:{r:claim},ordenes_trabajo:{ot}}),p=b.page(),r=p.context;
 vm.runInContext(fs.readFileSync('js/modules/commercial-document-controls.js','utf8'),r);
 r.SVCommercialOwnership={clean:v=>structuredClone(v),refresh(){}};r.SVSaleCosts=Costs.create(r);r.SVSaleWriter=Writer.create(r);
 r.SP_MODAL_KEY='r';r.SP_DATA={r:structuredClone(claim)};r.FB_PATHS={ordenesTrabajo:'sisventas/ordenes_trabajo',ventas:'sisventas/ventas'};
 r.SVPostventaDemand={assertLink:require('../js/core/postventa-demand-proposal').assertLink,perform:fn=>fn({financialByKey:async()=>({...b.get('sisventas/ventas/v'),fbKey:'v'}),assertCurrent(){},current:()=>true})};
 r.svCrearProgresoBoton=button=>{button.disabled=true;return{finalizar(){button.disabled=false;}};};
 r._buscarOTCanonicaPorClave=()=>({...b.get('sisventas/ordenes_trabajo/ot'),fbKey:'ot'});r.otEstaCerrada=v=>v.estado==='cerrada';
 r._svMontoPagadoVenta=()=>0;r._redondearPrecioActual=n=>Math.round(n*100)/100;
 r.SVCommercialApproval={recalculateSale:()=>({})};r.svAutorizarDescuentoVenta=async()=>true;
 r._svResolverVentaRegistro=()=>null;r.spRenderLista=()=>{};r.spActualizarMetricas=()=>{};r.spAbrirModal=()=>{};
 p.load(['spHistorialConNota','spVentaTieneDefinicionComercial','spIntegrarMaterialesOT','spConfirmarResolucionVisita','spCerrarReclamoRespetandoVenta']);
 const button={disabled:false},modal={removed:false,querySelector:s=>s.includes('input')?{value:'cobrada'}:button,remove(){this.removed=true;}};
 return{b,r,claim,ot,sale,button,modal,messages:p.messages,run:()=>r.spConfirmarResolucionVisita('r','v','VISITA',modal)};
}
test('paid visit closes the claim without touching the sale or payment',async()=>{
 const f=await fixture();f.b.state.sisventas.ventas.v.estadoPago='seniado';
 f.b.state.sisventas.ventas.v.totalPagado=30;
 const before=structuredClone(f.b.get('sisventas'));
 const sale={...before.ventas.v,fbKey:'v'};
 assert.equal(await f.r.spCerrarReclamoRespetandoVenta('r',sale,sale.items[0],'ot',{assertCurrent(){},current:()=>true}),true,JSON.stringify(f.messages));
 assert.equal(f.b.commits.length,1);
 assert.equal(f.b.get('sisventas/reclamos/r').estado,'cerrado');
 for(const field of ['ventas','pagos','ordenes_trabajo'])assert.deepEqual(f.b.get('sisventas/'+field),before[field]??null);
});
test('paid visit with concurrent extra or revoked resolution permission never commits',async()=>{
 for(const revoked of [false,true]){
  const f=await fixture();f.b.state.sisventas.ventas.v.estadoPago='seniado';
  const sale={...f.b.get('sisventas/ventas/v'),fbKey:'v'};
  if(revoked)f.r.tienePermiso=()=>false;
  else f.b.setHook(()=>{f.b.state.sisventas.ordenes_trabajo.ot.materiales=[{cod:'EXTRA',adicionalOT:true,qty:1,punit:10}];});
  assert.equal(await f.r.spCerrarReclamoRespetandoVenta('r',sale,sale.items[0],'ot',{assertCurrent(){},current:()=>true}),false);
  assert.equal(f.b.commits.length,0);
  assert.equal(f.b.get('sisventas/reclamos/r').estado,'ot_activa');
 }
});
test('la resolución real confirma venta y reclamo juntos con verificaciones de venta, reclamo y OT',async()=>{
 const f=await fixture();await f.run();
 assert.equal(f.b.commits.length,1,JSON.stringify(f.messages));assert.equal(f.b.direct.length,0);
 const cmd=f.b.commands[0];for(const p of ['sisventas/ventas/v','sisventas/reclamos/r','sisventas/ordenes_trabajo/ot'])assert.match(cmd.expectedHashes[p],/^[a-f0-9]{64}$/);
 assert.equal(f.b.get('sisventas/reclamos/r').estado,'cerrado');assert.equal(f.b.get('sisventas/ventas/v').manoObraPostVenta,'con_cargo');
 assert.deepEqual(f.b.get('sisventas/ordenes_trabajo/ot'),f.ot);
 for(const k of ['pagos','totalPagado','comisionados','total'])assert.deepEqual(f.b.get('sisventas/ventas/v')[k],f.sale[k]);
 assert.equal(f.modal.removed,true);assert.equal(f.button.disabled,false);assert(f.r.notify);
});
for(const domain of ['reclamos/r','ordenes_trabajo/ot'])test('un cambio concurrente de '+domain+' veta la resolución sin perder datos',async()=>{
 const f=await fixture();let changed=false;f.b.setHook(()=>{if(!changed){changed=true;const [d,k]=domain.split('/');f.b.state.sisventas[d][k].observacion='Cambio concurrente';}});await f.run();
 assert.equal(f.b.commits.length,0);assert.equal(f.b.get('sisventas/reclamos/r').estado,'ot_activa');assert.equal(f.b.get('sisventas/'+domain).observacion,'Cambio concurrente');
 assert.equal(f.modal.removed,false);assert.equal(f.button.disabled,false);assert.deepEqual(f.b.get('sisventas/ventas/v'),f.sale);
});
for(const [path,field,value] of [
 ['reclamos/r','otNumero','OT-DISTINTA'],['reclamos/r','ventaFbKey','otra-venta'],['ordenes_trabajo/ot','reclamoKey','otro-reclamo'],['ventas/v','otId','otra-ot']
])test('el cierre rechaza el vínculo contradictorio '+path+'/'+field,async()=>{
 const f=await fixture(),[domain,key]=path.split('/');
 f.b.state.sisventas[domain][key][field]=value;
 const before=structuredClone(f.b.get('sisventas'));
 await f.run();
 assert.equal(f.b.commands.length,0);
 assert.equal(f.b.commits.length,0);
 assert.deepEqual(f.b.get('sisventas'),before);
 assert.match(f.messages.at(-1),/vinculada cambió/);
});
test('un adicional concurrente en la OT veta toda la resolución y conserva los cobros',async()=>{
 const f=await fixture();
 const extra={productoKey:'p',adicionalOT:true,qty:1,punit:20};
 const payments=structuredClone(f.b.get('sisventas/pagos'));
 f.b.setHook(()=>{f.b.state.sisventas.ordenes_trabajo.ot.materiales=[extra];});
 await f.run();
 assert.equal(f.b.commits.length,0);
 assert.equal(f.b.get('sisventas/reclamos/r').estado,'ot_activa');
 assert.deepEqual(f.b.get('sisventas/ordenes_trabajo/ot').materiales,[extra]);
 assert.deepEqual(f.b.get('sisventas/ventas/v'),f.sale);
 assert.deepEqual(f.b.get('sisventas/pagos'),payments);
});

test('el número de OT coincide aun si la venta lo guardó como texto',async()=>{
 const f=await fixture();
 f.b.state.sisventas.ordenes_trabajo.ot.numero=42;
 f.b.state.sisventas.ventas.v.otNumero='42';
 await f.run();
 assert.equal(f.b.commits.length,1);
});

test('resolución de visita: doble gesto comparte la lectura y no presenta conflicto propio',async()=>{
 const f=await fixture(),read=f.r.SVPostventaDemand.perform;let attempts=0;
 f.r.SVPostventaDemand.perform=fn=>{attempts++;return read(fn);};
 await Promise.all([f.run(),f.run()]);
 assert.equal(attempts,1);assert.equal(f.b.commits.length,1);assert.equal(f.modal.removed,true);
});
for(const mode of ['salir','permiso','cerrar'])test('visita no confirma al cambiar '+mode+' mientras prepara la escritura',async()=>{
 const f=await fixture(),atomic=f.r.SVLaborWrites.atomic;
 f.modal.isConnected=true;
 f.r.SVLaborWrites={...f.r.SVLaborWrites,atomic:args=>{
  if(mode==='salir')f.r.SP_MODAL_KEY='distinto';
  if(mode==='permiso')f.r.tienePermiso=()=>false;
  if(mode==='cerrar')f.modal.isConnected=false;
  return atomic(args);
 }};
 await f.run();
 assert.equal(f.b.commits.length,0);assert.equal(f.b.get('sisventas/reclamos/r').estado,'ot_activa');
});
test('visita con acuse perdido exige verificar y otro gesto no vuelve a escribir',async()=>{
 const f=await fixture(),writer=f.r.SVSaleWriter;let sends=0;
 f.r.SVSaleWriter={...writer,async commit(...args){
  sends++;await writer.commit(...args);
  throw Object.assign(Error('acuse perdido'),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});
 }};
 await f.run();await f.run();
 assert.equal(sends,1);assert.equal(f.b.commits.length,1);
 assert.match(f.messages.join(' '),/verific|consult/i);
 assert.equal(f.modal.removed,false);
});
