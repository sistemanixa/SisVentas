'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {source}=require('./helpers/active-app').readActiveApp();
const {load}=require('./helpers/app-functions.cjs');
const {fixture}=require('./helpers/purchase-projection-hosts.fixture.cjs');
const Chain=require('./helpers/historical-reference-chain.cjs');
async function converted(){
 const data={clientes:{},ventas:{},pagos:{},presupuestos:{},productos:{},ordenes:{},ordenes_trabajo:{}};
 const backend=await require('./helpers/coordinated-backend.cjs').createCoordinatedBackend(data);
 const cfg=backend.state.sv_client_accounts_config;
 const proof={schema:1,generation:cfg.generation,writerMode:'coordinated-v1',scopeBootstrapVersion:1};
 Object.assign(cfg,proof);backend.state.sv_commercial_pages_config.accountWriter=proof;
 backend.state.sv_usuarios={u:{uid:'u',nombre:'Integrante sintético 0',rol:'admin',activo:true,empleadoFbKey:'syn_employee_00000'}};
 const f=await Chain.create({}, {...backend,synthetic:{data}});
 a.deepEqual(f.get('sisventas/ventas'),{});
 await f.createBudget();const conversion=await f.convert();
 a.equal(conversion.ventaFbKey,f.keys.sale);
 a.equal(f.get('sisventas/presupuestos/'+f.keys.budget).ventaGeneradaFbKey,f.keys.sale);
 return {f,conversion};
}
async function exercise(t,f,conversion,preview){
 const x=await fixture('detalle'),c=x.root,d=x.document,requests=[],rendered=[];
 const before=structuredClone(f.state),count=f.commits.length,key=f.keys.sale;
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})};
 const ownership=require('../cotizador/commercial-ownership').createCommercialOwnership({readAsUser:(p,user)=>f.store.readAsUser(p,user),auth:{verifyIdToken:async()=>({uid:'u'})},db,enabled:true});
 const history=require('../cotizador/commercial-sale-payments').create({ownership,store:f.store});
 for(const k of ['sv_commercial_pages','sv_commercial_pages_config','sv_client_accounts_config','sisventas'])x.set(k,f.state[k]);
 // Enable the indexed route in this fixture. No search or detail response is preloaded.
 x.set('sv_commercial_pages_config',{...f.state.sv_commercial_pages_config,searchReady:true,searchSchema:1});
 const add=id=>{const e=d.createElement('div');e.id=id;d.body.append(e);return e;};
 add('page-detalle').className='active';const panel=add('venta-detalle-view'),list=add('ventas-list-view');
 d.createTextNode=text=>{const el=d.createElement('span');el.textContent=text;return el;};
 const rows=[];let cut=true;
 Object.assign(c,{window:c,getComputedStyle:e=>e.style,svMesLocalISO:()=> '2026-11',structuredClone,crypto:require('node:crypto').webcrypto,AbortController,AbortSignal,URLSearchParams,TextEncoder,Uint8Array,
  location:{hostname:'127.0.0.1',search:preview?'?maintenance_preview=1':'',hash:'#/detalle'},
  isAuthenticated:true,ventasList:[],svFechaLocalISO:()=> '2026-11-04',
  renderVentasTabla:r=>{rows.splice(0,rows.length,...r);},ventasPuedeVerTodas:()=>true,
  toggleImagenComprobante(){},fbCargarProductos(){},ventaDetalleRepararVinculoOT(){},
  renderDetalleVenta:r=>{c._ventaDetalleActual=r;rendered.push(r);},
  _restaurarControlesFiltrosVentas(){},_aplicarFiltrosVentas:()=>c.SVCommercialPagesHost.renderList(),
  fetch:async(url,options)=>{
   const u=new URL(url);requests.push([u.origin,u.pathname+u.search,options.method]);
   if(cut)throw new TypeError('Failed to fetch');
   const req={url:u.pathname+u.search,method:options.method,headers:{authorization:options.headers.Authorization}};
   const actor=await ownership.authorize(req,'ventas');
   const record=(await ownership.readAuthorizedRecordsByIds(actor,'ventas',[key]))[key];
   const result=await history.load({actor,req,saleKey:key,record});
   return {ok:true,status:200,json:async()=>({ok:true,...result,record:{...result.record,fbKey:key}})};
  }});
 c.fbAuth.currentUser.getIdToken=async()=> 'fixture-token';
 load(c,['volverListaVentas','svNavegarDirecto','verDetalleVenta','verVenta','svFilaTieneTextoSeleccionado','_svResolverVentaRegistro','_svTxtClave','_svVentaClaves','_svRegistroPerteneceVenta']);
 const exec=code=>vm.runInContext(code,c);
 const mark=source.indexOf("if(['127.0.0.1','localhost'].includes(location.hostname)");
 a.ok(mark>0);exec(source.slice(source.indexOf('var SISVENTAS_FUNCTIONS = {'),source.indexOf('\n',mark)));
 const target=preview?c.SISVENTAS_FUNCTIONS.cotizadorProveedor:c.SISVENTAS_FUNCTIONS.salePaymentHistoryReader;
 a.ok(target);a.equal(Object.hasOwn(c.SISVENTAS_FUNCTIONS,'salePaymentHistoryReader'),!preview);
 for(const file of ['core/commercial-ownership','core/sale-payment-history.v1','modules/sales-indexed-host.v1'])exec(fs.readFileSync(require.resolve('../js/'+file),'utf8'));
 const host=c.SVCommercialPagesHost;
 await host.start(()=>true);a.ok(host.activeRoute());
 let task;const detail=c.verDetalleVenta;
 c.verDetalleVenta=id=>{const p=detail(id);if(p)task=p;return p;};
 c.conversion=conversion;
 load(c,['svCapturarContextoOperacion']);
 c.p=conversion.presupuesto;
 c.pptoActualId=f.keys.budget;
 const start=source.indexOf('const sesion=svCapturarContextoOperacion()',source.indexOf("const aceptar=accion==="));
 a.ok(start>0);
 exec(source.slice(start,source.indexOf('pptoAccion.confirmando=true',start)));
 a.ok(c.contextoConversion());
 const at=source.indexOf("svNavegarDirecto('detalle'",source.indexOf('var numeroVenta = (conversion.presupuesto'));
 a.ok(at>0);
 exec(source.slice(at,source.indexOf(';',source.indexOf("document.querySelector('[onclick*=detalle]')",at))+1));
 a.ok(task);await task;
 function denied(){
  a.match(panel.textContent,/No se pudo abrir la venta/);a.equal(x.notes.at(-1),'Failed to fetch');a.equal(rendered.length,0);
  a.equal(c._ventaDetalleActual,null);a.equal(c._svPagedSaleDetail,null);
  panel.querySelector('button').onclick();a.equal(panel.style.display,'none');a.notEqual(list.style.display,'none');
 }
 denied();
 a.equal(requests.length,1);await host.refresh();a.deepEqual(rows.map(r=>r.fbKey),[key],JSON.stringify(x.notes));
 await c.verVenta(rows[0].id);denied();
 a.equal(requests.length,2);await host.refresh();a.equal(rows[0].fbKey,key);
 cut=false;await c.verVenta(rows[0].id);
 a.equal(rendered.length,1,JSON.stringify(x.notes));
 a.equal(rendered[0].fbKey,key);a.equal(rendered[0].total,300);
 a.equal(c._svVentaPaymentHistoryReader.state(rendered[0]).status,'ready');
 a.deepEqual(requests,Array.from({length:3},()=>[new URL(target).origin,'/comerciales/ventas/registro/'+key+'?para=pagos','GET']));
 a.equal(f.commits.length,count);a.deepEqual(f.state,before);
 a.deepEqual(Object.keys(f.get('sisventas/ventas')),[key]);
 t.diagnostic((preview?'maintenance_preview local':'selector regional')+' · 2 cortes y 1 reapertura · 3 GET al mismo lector · 0 escrituras posteriores');
}
for(const preview of [false,true])test('F8 apertura tras conversión, corte combinado y recuperación · preview='+preview,async t=>{
 const {f,conversion}=await converted();await exercise(t,f,conversion,preview);
});
