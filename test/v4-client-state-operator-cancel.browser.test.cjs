'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{fixture}=require('./helpers/client-state-operator-browser.fixture.cjs');
const actions=['eliminar','baja-domicilio','reactivar','baja-interruptor','secundario'];
for(const width of [390,1280])for(const action of actions)test('Clientes operador '+width+' '+action+' cancela sin mutación',{timeout:45000},async()=>{
 const local=await fixture(),baseline=structuredClone(local.backend.state.sisventas),out=path.resolve(process.env.SV_CLIENT_OPERATOR_OUTPUT||'tmp/client-state-operator-private'),external=[],errors=[],writes=[],steps=[];let browser,page;
 fs.mkdirSync(out,{recursive:true});
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const url=new URL(r.url());if(url.origin===new URL(local.url).origin&&r.method()!=='GET'&&(/^\/laboral\/escritura$|^\/cobranzas\/operacion$|^\/comerciales\/ventas\/eliminar$/.test(url.pathname)))writes.push({method:r.method(),path:url.pathname});});
  await page.route('**/*',route=>{if(new URL(route.request().url()).origin===new URL(local.url).origin)return route.continue();external.push(route.request().url());return route.abort();});
  await page.route('**/fixture-bootstrap.js',async route=>{const response=await route.fetch();await route.fulfill({response,body:local.bootstrap(await response.text())});});
  await page.goto(local.url);await page.locator('#ventas-tbody tr').nth(1).waitFor();
  if(width===390){await page.getByRole('button',{name:'Menú',exact:true}).tap();await page.locator('.sidebar.open').waitFor();}else await page.locator('.sidebar').hover();
  await page.locator('.sidebar .nav-item').getByText('Clientes',{exact:true}).click();await page.locator('#page-clientes.active').waitFor();if(width===1280)await page.mouse.move(900,130);
  if(width===390)await page.locator('#mob-overlay').waitFor({state:'hidden'});
  const row=page.locator('#cli-tbody .cli-grupo-row[data-cid="'+(action==='reactivar'?'inactive':action==='baja-domicilio'||action==='secundario'?'unified':'alone')+'"]');await row.waitFor();
  const requestsBefore=writes.length;
  if(action==='secundario'){
   await row.getByRole('button',{name:'Ver direcciones',exact:true}).click();
   const secondary=page.locator('#cli-tbody .cli-sede-row').filter({hasText:'Calle sintética 2'});await secondary.waitFor();assert.match(await secondary.innerText(),/Inactivo/);assert.equal(await secondary.getByRole('button',{name:/Reactivar/}).count(),0);
  }else{
   if(action==='eliminar')await row.getByRole('button',{name:'Eliminar cliente',exact:true}).click();
   if(action==='baja-domicilio')await row.getByRole('button',{name:'Dar de baja domicilio principal',exact:true}).click();
   if(action==='reactivar')await row.getByRole('button',{name:'Reactivar cliente',exact:true}).click();
   if(action==='baja-interruptor')await row.locator('label.toggle-sw').click();
   const dialog=page.locator('.sv-system-dialog-overlay');await dialog.waitFor();const text=await dialog.innerText();
   if(action==='eliminar'){assert.match(text,/Eliminar cliente/);assert.match(text,/no se puede deshacer/);assert.doesNotMatch(text,/¿Dar de baja/);}
   if(action==='baja-domicilio'){assert.match(text,/Dar de baja/);assert.match(text,/Se conservarán ventas, presupuestos, OT, cuenta corriente y credenciales/);assert.match(text,/nuevas operaciones/);}
   if(action==='reactivar')assert.match(text,/Reactivar este cliente/);
   if(action==='baja-interruptor')assert.match(text,/Se conservarán sus movimientos e historial/);
   steps.push({action,message:text});await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();await dialog.waitFor({state:'detached'});
   if(action==='reactivar')await row.getByRole('button',{name:'Reactivar cliente',exact:true}).waitFor();
   if(action==='baja-interruptor')assert.equal(await row.getByRole('checkbox',{name:'Dar de baja cliente',exact:true}).isChecked(),true,'Cancelar debe restaurar estado visual activo');
  }
  assert.equal(writes.length,requestsBefore,'Cancelar no envía escritura');assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0,'Cancelar no ejecuta SDK writes');assert.equal(local.backend.commits.length,0);assert.equal(local.backend.commands.length,0);assert.deepEqual(local.backend.state.sisventas,baseline);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(out,action+'-'+width+'.private.png'),fullPage:false});
 }catch(error){if(page)await page.screenshot({path:path.join(out,action+'-'+width+'-failed.private.png'),fullPage:false}).catch(()=>{});throw error;}
 finally{fs.writeFileSync(path.join(out,action+'-'+width+'.private.json'),JSON.stringify({width,action,steps,errors,external,writes,commits:local.backend.commits.length},null,2));await browser?.close();local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
