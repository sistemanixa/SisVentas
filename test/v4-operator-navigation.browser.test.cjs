'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{start}=require('./fixtures/commercial-full-app.cjs');
const {installOfficeFixture}=require('./helpers/operator-office-transport.fixture.cjs');
const routes=[['Nueva venta','venta'],['Presupuestos','presupuesto'],['Órdenes de compra','ordenes'],['Stock de oficina','stockoficina'],['Órdenes de trabajo','ordentrabajo'],['Cobranzas','cobranzas']];
test('Operador nuevo: encuentra seis circuitos desde menú y regresa sin operaciones incidentales',{timeout:60000},async()=>{
 const local=await start({count:2,startPage:'detalle'}),before=structuredClone(local.backend.state.sisventas),external=[],errors=[],observations=[];let browser,page;
 const output=path.resolve(process.env.SV_OPERATOR_OUTPUT||'tmp/v4-operator-private');fs.mkdirSync(output,{recursive:true});
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width:1280,height:900},serviceWorkers:'block'});page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{if(new URL(route.request().url()).origin===new URL(local.url).origin)return route.continue();external.push(route.request().url());return route.abort();});
  await page.route('**/fixture-bootstrap.js',async route=>{const response=await route.fetch(),body=await response.text(),hold="__moduleAuditSourceControl.hold(['productos','empleados']);";assert.equal(body.split(hold).length-1,1);await route.fulfill({response,body:body.replace(hold,'')});});
  await installOfficeFixture(page,local);
  await page.goto(local.url);await page.locator('#ventas-tbody tr').nth(1).waitFor();
  for(const [label,id]of routes){
   const started=Date.now();await page.locator('.sidebar').hover();await page.locator('.sidebar .nav-item:visible').filter({hasText:new RegExp('^\\s*'+label+'\\s*$')}).click();
   const surface=page.locator('#page-'+id+'.active');await surface.waitFor();
   await surface.getByText(/\S/).first().waitFor({state:"attached"});const content=await (async()=>{await page.waitForFunction(id=>document.querySelector('#page-'+id+'.active')?.innerText.trim().length>0,id);return (await surface.innerText()).trim()})();assert(content.length>0,label+' no puede quedar vacío');
   observations.push({route:id,elapsedMs:Date.now()-started,visibleText:content.slice(0,2000),scope:'entry/return only, no financial operation'});
   await page.screenshot({path:path.join(output,'entry-'+id+'.private.png'),fullPage:false});
   await page.locator('.sidebar').hover();await page.locator('.sidebar').getByRole('button',{name:'Detalle ventas',exact:true}).click();await page.locator('#page-detalle.active').waitFor();
  }
  assert.deepEqual(local.backend.state.sisventas,before);assert.equal(local.backend.commits.length,0);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 }catch(error){if(page)await page.screenshot({path:path.join(output,'navigation-failed.private.png'),fullPage:false}).catch(()=>{});throw error;}
 finally{fs.writeFileSync(path.join(output,'navigation.private.json'),JSON.stringify({observations,errors,external,commits:local.backend.commits.length},null,2));await browser?.close();local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
