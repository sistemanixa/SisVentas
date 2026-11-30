'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{createRequire}=require('node:module'),{chromium}=require('playwright');
const sourceRoot=path.resolve(process.env.SV_OT_LINK_SOURCE_ROOT||path.join(__dirname,'..')),at=createRequire(path.join(sourceRoot,'cotizador/index.js'));
async function setup(scenario){
 const claim=scenario==='claim';
 const fixture=await at('../test/fixtures/commercial-full-app.cjs').start({count:1}),state=fixture.backend.state,Model=at('../js/core/record-list-model'),Activation=at('../scripts/lib/record-list-activation.cjs');
 state.sisventas.ordenes_trabajo={};
 for(const [key,id]of [['ot208','OT-208'],['ot209','OT-209']]){
  if(scenario==='single'&&key==='ot209')continue;
  const original={id,origen:claim&&key==='ot209'?'reclamo':'venta',ventaFbKey:'fixture0',ventaKey:'fixture0',ventaId:'V-FIXTURE-0',clienteFbKey:'c',cliente:'Cliente ficticio',estado:'pendiente',fecha:'2026-12-02',materiales:[{cod:'P-0',qty:1,vendida:1,entregada:0,instalada:0,devuelta:0}],...(claim&&key==='ot209'?{reclamoKey:'claim'}:{})},p='sisventas/ordenes_trabajo/'+key;
  state.sisventas.ordenes_trabajo[key]=Model.plan(p,null,original,'fixture-'+key)[p];
 }
 Object.assign(state.sisventas.ventas.fixture0,{otId:scenario==='duplicate'?'ot209':'ot208',otNumero:scenario==='duplicate'?'OT-209':'OT-208',otGenerada:true});
 const prepared=await Activation.scan(async(p,options)=>{const value=fixture.backend.get(p);return options?.shallow&&value!==null?Object.fromEntries(Object.keys(value).map(k=>[k,true])):value;});
 state.sisventas.listados_resumen=prepared.indexes;state.sv_record_list_config={schema:1,ready:true};
 assert.equal(Object.keys(Model.parseIndex('ordenes_trabajo',state.sisventas.listados_resumen.ordenes_trabajo)).length,scenario==='single'?1:2);
 return fixture;
}
for(const width of [390,1280])test('full active sale detail keeps explicit OT and reports duplicate without writing '+width,{timeout:45000},async()=>{
 for(const scenario of ['duplicate','single','claim']){
  const fixture=await setup(scenario),before=structuredClone(fixture.backend.state.sisventas);let browser,page;
  try{
   browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8000);await page.addInitScript(()=>localStorage.setItem('nixa_dark','1'));
   await page.route('**/*',route=>route.request().url().startsWith(fixture.url)?route.continue():route.abort());
   const db={ref:p=>({get:async()=>({val:()=>fixture.backend.get(p)})})},ownership=at('../cotizador/commercial-ownership').createCommercialOwnership({db,auth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'FICTICIO-SIN-VALIDEZ');assert.equal(revoked,true);return{uid:'u'};}},enabled:true,readAsUser:(p,a)=>fixture.backend.store.readAsUser(p,a)});
   await page.route('**/comerciales/ventas/registro/*',async route=>{const request=route.request(),url=new URL(request.url());if(url.search)return route.continue();try{const actor=await ownership.authorize({method:request.method(),url:url.pathname,headers:request.headers()},'ventas'),key=decodeURIComponent(url.pathname.split('/').at(-1)),record=(await ownership.readAuthorizedRecordsByIds(actor,'ventas',[key]))[key];assert.ok(record);return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,record:{...record,fbKey:key}})});}catch(error){return route.fulfill({status:error.statusCode||503,contentType:'application/json',body:JSON.stringify({ok:false,mensaje:'Lectura ficticia rechazada'})});}});
   await page.goto(fixture.url);await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);
   await page.evaluate(()=>{__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');});
   assert.equal(await page.evaluate(()=>{const names=Array.from(document.scripts).map(s=>s.src);return typeof SVSaleOTLink?.inspect==='function'&&names.findIndex(s=>s.includes('/js/core/sale-ot-link.js'))<names.findIndex(s=>/\/js\/app\.v/.test(s));}),true);
   await page.evaluate(()=>{showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');});await page.waitForFunction(expected=>window._otsDatosCargados&&otData.length===expected,scenario==='single'?1:2);
   await page.evaluate(()=>{showPage('detalle');svCargarDatosDePaginaActual('detalle');});await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);
   const writes=await page.evaluate(()=>__moduleAudit.writes.length);await page.locator('#ventas-tbody tr').first().click();
   const card=page.locator('#venta-detalle-seguimiento .metric').filter({has:page.locator('.m-label',{hasText:'OT asociada'})});await card.waitFor({state:'visible'});
   assert.equal(await card.locator('.m-value').innerText(),scenario==='duplicate'?'OT-209':'OT-208');
   if(scenario==='duplicate')assert.match(await card.locator('.m-sub').innerText(),/Hay 2 OT para esta venta/);else assert.equal(await card.locator('.m-sub').innerText(),'Abrir orden de trabajo');
   const output=path.join(__dirname,'../tmp/sale-ot-link-native');fs.mkdirSync(output,{recursive:true});await card.scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(output,scenario+'-'+width+'.png')});
   await card.click();await page.waitForFunction(expected=>document.querySelector('#ot-det-num')?.textContent===expected,scenario==='duplicate'?'OT-209':'OT-208');await page.locator('#page-ordentrabajo.active #ot-detalle-view').waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),writes);assert.equal(fixture.backend.commands.length,0);assert.equal(fixture.backend.commits.length,0);assert.deepEqual(fixture.backend.state.sisventas,before);
  }catch(error){if(page)console.error('Fictitious OT link diagnostics',await page.evaluate(()=>({errors:__moduleAudit.errors,notices:window.__fixtureNotifications,active:document.querySelector('.page.active')?.id,detailStyle:document.querySelector('#ot-detalle-view')?.getAttribute('style'),body:document.body.innerText.slice(-800)})));throw error;}finally{await browser?.close();await new Promise(resolve=>fixture.server.close(resolve));}
 }
});
