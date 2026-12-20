'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
function setup(){
 const source=fs.readFileSync(require.resolve('./auth-account-transition.test.cjs'),'utf8');
 const end=source.indexOf('function withdrawn(');
 a.ok(end>0);
 const {make,user}=vm.compileFunction(source.slice(0,end)+'\nreturn {make,user};',['require'])(require);
 const f=make(),{c}=f;
 const card=fs.readFileSync(require.resolve('./dashboard-card-audit.test.cjs'),'utf8');
 const {c:d,node}=vm.compileFunction(card.slice(0,card.search(/^test\('/m))+'\nreturn fixture();',['require'])(require);
 const get=c.document.getElementById;
 c.document.getElementById=id=>get(id)||(id.startsWith('cc-')?Object.assign(node(id),{removeAttribute(){},replaceChildren(){this.innerHTML=''},querySelector(){return null}}):null);
 c.document.querySelectorAll=()=>[];c.document.querySelector=()=>null;
 c.location={hash:'#/dashboard'};c._svEsPaginaActiva=k=>k==='dashboard';
 c.SVUserDirectory.profile=async u=>({uid:u.uid,fbKey:'new',activo:true,rol:'admin'});
 c.SVClientAccountHost=require('../js/modules/client-account-host.v1.js').install(c);
 c.SVClientAccountLegacyReconcile=require('../js/modules/client-account-legacy-reconcile.v1.js').install(c);
 for(const key of ['DASHBOARD_DATOS_REVISION','DASHBOARD_ULTIMO_CONTEXTO','dashRenderOTResumen','dashRenderAgendaResumen','dashCargarAgendaInterna','obtenerVentasActivasSisVentas','ventasVisiblesParaUsuario','_historialPagosCompleto','SVDataReadiness','actualizarDolarDashboard','actualizarVigenciaPreciosDashboard','actualizarKpiIvaDashboard','dashDatosOTResumen'])c[key]=d[key];
 c._set=(k,v)=>node(k).textContent=v;c.renderRentabilidadDashboard=()=>{};
 c._svResumenCuentaCorriente=rows=>({pendiente:rows.reduce((n,v)=>n+v.total,0),clientesConSaldo:rows.length});
 c.obtenerVentasActivasSisVentas=()=>c.ventasList;
 load(c,['svPintarPresupuestosDashboard','renderKPIsDashboard','_ccLimpiarCobroSeleccionado','_ccRetirarRetornoAnterior']);
 c.document.addEventListener('sisventas:session-ended',c._ccRetirarRetornoAnterior);
 const pending=Object.freeze({status:'pending'});
 c.SVLaborWriteRecovery={state:()=>pending,discard:()=>a.fail('No descartar el diario')};
 Object.assign(c,{currentUser:'Ficticio',ventasList:[],_ccMapActual:{b:{nombre:'Anterior',total:789,cobrado:100}},
  _ccExtractoActual:{nombre:'Anterior'},_ccVistaExtractoActual:{movimientos:[{}]},
  _ccNombreActual:'Anterior',_ccCuentaKeyActual:'b',_ccClienteKeyActual:'b',
  _ccRetornoCobro:{cuenta:'b'},_ccCobrosSeleccionados:['p']});
 return {...f,user,node,pending};
}
for(const direct of [true,false])test('retiro legacy y Dashboard, cambio directo='+direct,async()=>{
 const {c,emit,user,node,pending}=setup();
 // The host requires an authenticated Dashboard with a reconciled generation.
 c.fbDB={};
 c.TODOS_MODULOS.push({id:'dashboard'},{id:'cuentacorriente'});
 c.svPuedeLeerDominio=()=>true;
 c.SVDataReadiness={...c.SVDataReadiness,status:()=>({ready:true,errors:[]})};
 const reconcile=()=>a.equal(c.SVClientAccountHost.dashboardDebtReady(true),true);
 const debt=()=>{c.renderKPIsDashboard(true);return node('kpi-deuda').textContent};
 reconcile();a.equal(debt(),'$689');
 if(!direct)await emit(null);
 await emit(user('v'));a.equal(c.currentUserUid,'v');
 c.document.dispatchEvent(new CustomEvent('sisventas:session-ready'));
 a.equal(debt(),'—');
 for(const key of ['_ccMapActual','_ccExtractoActual','_ccVistaExtractoActual','_ccRetornoCobro','_ccCobrosSeleccionados'])a.equal(c[key],null,key);
 for(const key of ['_ccNombreActual','_ccCuentaKeyActual','_ccClienteKeyActual'])a.equal(c[key],'',key);
 a.equal(c.SVLaborWriteRecovery.state(),pending);
 c._historialPagosCompleto=[];c.clientesData=[];c.ventasList=[];
 reconcile();a.equal(debt(),'$0');
 c._fechaEsDia=()=>false;c.ventasList=[{fecha:'',total:42}];a.equal(debt(),'—');reconcile();a.equal(debt(),'$42');
 c._ccMapActual={b:{total:42,cobrado:12}};a.equal(debt(),'—');reconcile();a.equal(debt(),'$30');
});
test('misma cuenta conserva su conciliación',async()=>{
 const {c,emit,user}=setup(),map=c._ccMapActual;
 await emit(user('u'));a.equal(c._ccMapActual,map);a.equal(c._ccClienteKeyActual,'b');
});
