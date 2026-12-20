const vm=require('node:vm'),fs=require('node:fs'),a=require('node:assert/strict'),Host=require('../js/modules/client-account-host.v1'),{functionSource}=require('./helpers/app-functions.cjs');
const fixtureText=fs.readFileSync('test/client-account-legacy-reconcile.test.cjs','utf8');
const fixture=Function('assert','vm','functionSource','install',fixtureText.slice(fixtureText.indexOf('function fixture()'),fixtureText.indexOf("\ntest('actual legacy"))+'\nreturn fixture;')(a,vm,functionSource,require('../js/modules/client-account-legacy-reconcile.v1').install);
const test=require("node:test");for(const event of ['permissions-changed','role-changed','database-changed'])test(event,async()=>{
 const f=fixture(),r=f.root,noop=()=>{},end=Error('Fin del KPI');
 let route='cuentacorriente',access=true;
 Object.assign(r,{_svPaginaDesdeRuta:()=>route,_svEsPaginaActiva:id=>route===id,permisoModulo:id=>id==='dashboard'||access,
 SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},SVClientAccountWriterProof:{resolve:async()=>({config:null})},
 currentUser:'Demo',DASHBOARD_DATOS_REVISION:1,tienePermiso:()=>access,dashRenderOTResumen:noop,dashRenderAgendaResumen:noop,dashCargarAgendaInterna:noop,
 obtenerVentasActivasSisVentas:()=>[],ventasVisiblesParaUsuario:v=>v,_set:(id,val)=>f.node(id).textContent=val,
 svPintarPresupuestosDashboard(){throw end},addEventListener:noop});
 const d=r.document;d.getElementById=id=>['cc-native-pages','cc-movimientos','modal-pago-cuenta','page-cuentacorriente'].includes(id)?null:f.node(id);
 f.node('cc-tbody').replaceChildren=noop;
 r.SVClientAccountHost=Host.install(r);a.equal(await r.SVClientAccountHost.start(),false);
 r.SVClientAccountLegacyReconcile=f.start();f.setReady(true);f.flush();
 const original=r._ccMapActual;a.equal(original.ficticio.total,100);a.equal(original.ficticio.cobrado,20);
 r._svConstruirCuentaCorriente=()=>({});
 for(const name of ['_svResumenCuentaCorriente','renderKPIsDashboard'])vm.runInContext(functionSource(name),r);
 route='dashboard';f.emit('sisventas:page-changed');

 const read=()=>f.node('kpi-deuda').textContent;
 function paint(){try{r.renderKPIsDashboard(true)}catch(e){if(e!==end)throw e}return read()}
 a.equal(paint(),'$80');
 r.clientesData=[];
 if(event==='database-changed')r.fbDB={};else access=false;
 if(event==='role-changed')r.currentRole='vendedor';
 f.emit('sisventas:'+event);f.flush();
 a.equal(read(),'—');a.equal(paint(),'—');
 r.actualizarConciliacionComercial();a.equal(read(),'—');
 access=true;r.ventasList=[];r._historialPagosCompleto=[];
 r.actualizarConciliacionComercial();a.equal(paint(),'—');
 r.clientesData=[];f.setReady(false);r.actualizarConciliacionComercial();a.equal(paint(),'—');
 f.setReady(true);f.setErrors(['ventas']);r.actualizarConciliacionComercial();a.equal(read(),'—');
 f.setErrors([]);r.actualizarConciliacionComercial();a.equal(paint(),'$0');
 r.tienePermiso=()=>false;
 r._svConstruirCuentaCorriente=()=>({x:{total:99,cobrado:0}});
 r.actualizarConciliacionComercial();a.equal(read(),'—');a.equal(f.node('kpi-deuda-sub').textContent,'—');
 a.equal(paint(),'—');a.equal(f.node('kpi-deuda-sub').textContent,'—');
 r.SVCommercialPagesHost={activeRoute:()=>true,financialState:()=>({recent:[],debtCents:2200,debtorCount:1}),dayTotals:()=>({salesCents:0})};
 r.svFechaLocalISO=()=>'';a.equal(paint(),'—');a.equal(f.node('kpi-deuda-sub').textContent,'—');
});
