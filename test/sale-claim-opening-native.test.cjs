'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {start}=require('./fixtures/commercial-full-app.cjs'),{install}=require('./helpers/sale-payment-history-http-fixture.cjs');
test('claim order shown from a cold sale without creating another order',async()=>{
 const local=await start();let browser;
 try{
 const data=local.backend.state.sisventas,s=data.ventas.fixture0;
 s.origen='reclamo';s.reclamoKey='claim';
 data.reclamos={claim:{otKey:'ot',otId:'OT-7',ventaFbKey:'fixture0',ventaId:s.id}};
 data.ordenes_trabajo={ot:{id:'OT-7',ventaFbKey:'fixture0',reclamoFbKey:'claim',ventaId:s.id,estado:'completada'}};
 const Model=require('../js/core/record-list-model'),Activation=require('../scripts/lib/record-list-activation.cjs');
 for(const path of ['ordenes_trabajo/ot','reclamos/claim']){
  const p='sisventas/'+path,[bucket,key]=path.split('/');
  data[bucket][key]=Model.plan(p,null,data[bucket][key],'fixture-'+key)[p];
 }
 const prepared=await Activation.scan(async(p,options)=>{const value=local.backend.get(p);return options?.shallow&&value!=null?Object.fromEntries(Object.keys(value).map(k=>[k,true])):value;});
 data.listados_resumen=prepared.indexes;local.backend.state.sv_record_list_config={schema:1,ready:true};
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(6000);
 page.on('pageerror',e=>console.log(e.message.slice(0,100)));
 await page.route('**/*',route=>route.request().url().startsWith(local.url)?route.continue():route.abort());
 await install(page,local);await page.goto(local.url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===50);
 await page.evaluate(()=>{__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');});
 await page.locator('#ventas-tbody tr').first().click();
 const panel=page.locator('#venta-detalle-view');
 await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
 await panel.getByText('OT-7',{exact:true}).waitFor();
 assert.equal(await panel.getByText('Crear OT',{exact:false}).count(),0);
 await panel.getByText('OT-7',{exact:true}).click();
 await page.locator('#ot-det-num').filter({hasText:'OT-7'}).waitFor({state:'visible'});
 assert.equal(local.backend.commands.length,0);assert.equal(local.backend.commits.length,0);
 }finally{await browser?.close();await new Promise(resolve=>local.server.close(resolve));}
});
