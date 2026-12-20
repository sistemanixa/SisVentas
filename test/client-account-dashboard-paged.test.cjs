const vm=require('node:vm'),fs=require('node:fs'),a=require('node:assert/strict'),Host=require('../js/modules/client-account-host.v1'),{functionSource}=require('./helpers/app-functions.cjs');
const fixtureText=fs.readFileSync(require('node:path').join(__dirname,'client-account-legacy-reconcile.test.cjs'),'utf8');
const fixture=Function('assert','vm','functionSource','install',fixtureText.slice(fixtureText.indexOf('function fixture()'),fixtureText.indexOf("\ntest('actual legacy"))+'\nreturn fixture;')(a,vm,functionSource,require('../js/modules/client-account-legacy-reconcile.v1').install);
const test=require('node:test');for(const mode of ['missing','stale'])test('paged dashboard ignores '+mode+' classic history',async()=>{
 const f=fixture(),r=f.root,noop=()=>{},end=Error('Fin del KPI');
 let route='dashboard',access=true;
 Object.assign(r,{_svPaginaDesdeRuta:()=>route,_svEsPaginaActiva:id=>route===id,permisoModulo:id=>id==='dashboard'||access,
 SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},SVClientAccountWriterProof:{resolve:async()=>({config:null})},
 currentUser:'Demo',DASHBOARD_DATOS_REVISION:1,tienePermiso:()=>access,dashRenderOTResumen:noop,dashRenderAgendaResumen:noop,dashCargarAgendaInterna:noop,
 obtenerVentasActivasSisVentas:()=>[],ventasVisiblesParaUsuario:v=>v,_set:(id,val)=>f.node(id).textContent=val,
 svPintarPresupuestosDashboard(){throw end},addEventListener:noop});
 const d=r.document;d.getElementById=id=>['cc-native-pages','cc-movimientos','modal-pago-cuenta','page-cuentacorriente'].includes(id)?null:f.node(id);
 f.node('cc-tbody').replaceChildren=noop;
 r.SVClientAccountHost=Host.install(r);a.equal(await r.SVClientAccountHost.start(),false);

 vm.runInContext(functionSource('renderKPIsDashboard'),r);
 r.ventasList=undefined;r._historialPagosCompleto=undefined;
 r._ccMapActual=mode==='missing'?null:new Proxy({},{ownKeys(){a.fail('read stale account map')}});
 r._svResumenCuentaCorriente=()=>a.fail('classic summary requested');
 r.svFechaLocalISO=()=>'';
 r.SVCommercialPagesHost={activeRoute:()=>true,financialState:()=>({recent:[],debtCents:2200,debtorCount:1}),dayTotals:()=>({salesCents:0})};
 a.throws(()=>r.renderKPIsDashboard(true),e=>e===end);
 a.equal(f.node('kpi-deuda').textContent,'$22');
 a.equal(f.node('kpi-deuda-sub').textContent,'1 cliente con saldo');
});
