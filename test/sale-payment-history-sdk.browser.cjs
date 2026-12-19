'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {executablePath}=require('./helpers/chromium-executable.cjs');
const {start}=require('./fixtures/commercial-full-app.cjs');
const projection=require('../cotizador/sale-payment-history-projection');

for(const width of [390,1280])test('Detalle con lector SDK de ensayo y cambio de revisión '+width,{timeout:45000},async t=>{
 const local=await start({count:2,paymentAmount:1600});
 t.after(()=>{local.server.closeAllConnections();local.server.close();});
 const state=local.backend.state,{ventas,pagos}=state.sisventas;
 ventas.fixture0.totalPagado=1600;
 const key='fixture0',base=projection.ROOT,paths=[base+'/records/'+key,'sisventas/ventas/'+key,base+'/current/'+key];
 const rows=projection.prepare({sales:ventas,payments:pagos,index:state.sv_labor_indexes.paymentRefs_v1})[base];
 const original=structuredClone(state),http=[];
 const browser=await chromium.launch({headless:true,executablePath:executablePath(chromium)});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.pathname.includes('/comerciales/ventas/registro/')&&u.searchParams.get('para')==='pagos'){
   http.push(u.pathname);return route.abort();
  }
  return u.origin===new URL(local.url).origin?route.continue():route.abort();
 });
 await page.goto(local.url);
 const row=page.locator('#ventas-tbody tr').filter({hasText:'V-FIXTURE-0'});
 await row.waitFor();
 await page.evaluate(({paths,values})=>{
  const get=window.fbGet,app={name:'fixture'};
  window.fbAuth.app=window.fbDB.app=app;
  window.SVSalePaymentHistorySDK=true;
  window.fixtureReads=[];
  window.fbGet=async ref=>{
   const i=paths.indexOf(ref.path);
   if(i<0){
    if(['sisventas/ventas','sisventas/pagos','sv_sale_payment_history/v1'].includes(ref.path)){
     window.fixtureReads.push(ref.path);throw Error('Unexpected collection');
    }
    return get(ref);
   }
   window.fixtureReads.push(ref.path);
   const v=structuredClone(values[i]);
   if(i===2&&window.fixtureReads.length===3)v.revision++;
   return {val:()=>v};
  };
 },{paths,values:[rows.records[key],ventas[key],rows.current[key]]});
 const view=page.locator('#venta-detalle-view'),history=page.locator('#venta-detalle-pagos');
 await row.click();
 await view.getByText('No se pudo abrir la venta. Volvé a intentarlo.',{exact:true}).waitFor();
 assert.deepEqual(await page.evaluate(()=>window.fixtureReads),paths);
 assert.equal(await history.getByText('Sin pagos registrados',{exact:true}).count(),0);
 await view.getByRole('button',{name:'Volver',exact:true}).click();
 await row.click();
 await history.scrollIntoViewIfNeeded();
 await history.locator('[data-sale-payment]').waitFor();
 await page.waitForFunction(()=>document.getElementById('venta-detalle-pagos').innerText.includes('1.600'));
 assert.match(await history.innerText(),/1\.600/);
 assert.match(await history.innerText(),/Transferencia/);
 assert.equal(await history.getByText('Saldo cancelado',{exact:false}).count(),1);
 assert.deepEqual(await page.evaluate(()=>window.fixtureReads),paths.concat(paths));
 assert.deepEqual(http,[]);
 assert.deepEqual(state,original);
});
