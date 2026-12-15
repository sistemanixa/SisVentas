'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{start}=require('./fixtures/commercial-full-app.cjs');
const output=path.resolve(process.env.SV_OPERATOR_OUTPUT||'tmp/v4-operator-390-private');
async function until(check,label){const deadline=Date.now()+12000;while(Date.now()<deadline){const result=check();if(result)return result;await new Promise(r=>setTimeout(r,25));}throw Error(label);}
async function navigate(page,label,id){
 await page.getByRole('button',{name:'Menú',exact:true}).tap();await page.locator('.sidebar.open').waitFor();
 await ((await page.locator('.sidebar').getByRole('button',{name:label,exact:true}).count())===1?page.locator('.sidebar').getByRole('button',{name:label,exact:true}):page.locator('.sidebar .nav-item:visible').filter({hasText:new RegExp('^\\s*'+label+'\\s*$')})).tap();await page.locator('#page-'+id+'.active').waitFor();
 await page.locator('#mob-overlay').waitFor({state:'hidden'});assert.equal(await page.locator('.sidebar.open').count(),0,'navegar libera menú móvil');
 assert.notEqual(await page.locator('body').evaluate(node=>node.style.overflow),'hidden','navegar libera scroll del fondo');
}
async function rapidTap(page,control){await control.tap({trial:true});const box=await control.boundingBox();assert(box);const x=box.x+box.width/2,y=box.y+box.height/2;await control.tap();await page.touchscreen.tap(x,y);}

async function pick(page,body){const first=page.locator(body+' tr').first(),opener=first.locator('.prod-selector');await opener.scrollIntoViewIfNeeded();await opener.click();await page.locator('#prod-drop-inp').fill('P-0');await page.locator('#prod-drop-list .prod-drop-item[data-pid="p0"]').click();if(body==='#pp-body')await page.getByRole('button',{name:'Seguir cargando',exact:true}).click();await first.locator('.qty').fill('2');await first.locator('.qty').press('Tab');return first;}
for(const kind of ['venta','presupuesto'])test('Operador móvil390: '+kind+' desde navegación, selector, doble clic y retorno',{timeout:60000},async()=>{
 const local=await start({count:2,startPage:'detalle',budgetSDK:kind==='presupuesto'}),external=[],errors=[],steps=[],domain=kind==='venta'?'ventas':'presupuestos';let browser,page;
 const original=structuredClone(local.backend.state.sisventas),before=new Set(Object.keys(local.backend.get('sisventas/'+domain)||{}));fs.mkdirSync(output,{recursive:true});
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block'});page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{if(new URL(route.request().url()).origin===new URL(local.url).origin)return route.continue();external.push(route.request().url());return route.abort();});
  // The standard full-app harness deliberately holds these two real data sources.
  // Remove only that synthetic hold before startup; do not prime caches, grant readiness or replace product actions.
  await page.route('**/fixture-bootstrap.js',async route=>{const response=await route.fetch(),body=await response.text(),hold="__moduleAuditSourceControl.hold(['productos','empleados']);";assert.equal(body.split(hold).length-1,1);await route.fulfill({response,body:body.replace(hold,'')});});
  await page.goto(local.url);await page.locator('#ventas-tbody tr').nth(1).waitFor();
  await page.locator('#notif').evaluate(node=>{node.dataset.messages='';new MutationObserver(()=>{node.dataset.messages+=node.innerText+' | '}).observe(node,{childList:true,subtree:true,characterData:true})});
  const startAt=Date.now();
  if(kind==='venta'){
   await navigate(page,'Nueva venta','venta');await page.locator('#det-body .prod-selector').first().waitFor();
   await page.locator('#cli-inp').fill('Cliente ficticio');await page.locator('#busq-drop-global').getByText('Cliente ficticio',{exact:true}).first().click();
   await pick(page,'#det-body');await page.locator('#venta-obs').fill('Operador sintético V4, doble clic');
   steps.push({name:'formulario completo por controles',elapsedMs:Date.now()-startAt});
   await rapidTap(page,page.getByRole('button',{name:'Confirmar venta',exact:true}));
  }else{
   await navigate(page,'Presupuestos','presupuesto');await page.getByRole('button',{name:'Nuevo presupuesto',exact:true}).click();await page.locator('#ppto-form-view').waitFor();
   await page.locator('#pp-cli').fill('Cliente ficticio');await page.locator('#busq-drop-global').getByText('Cliente ficticio',{exact:true}).first().click();
   await pick(page,'#pp-body');await page.locator('#pp-obs').fill('Operador sintético V4, doble clic');
   steps.push({name:'formulario completo por controles',elapsedMs:Date.now()-startAt});
   await rapidTap(page,page.getByRole('button',{name:'Guardar borrador',exact:true}));
  }
  // Backend state is an independent oracle; it never replaces a user action.
  if(kind==='presupuesto'){await page.getByText(/guardar igualmente conservando estos valores/i).waitFor();await page.getByRole('button',{name:'Confirmar',exact:true}).click();}
  const added=await until(()=>Object.entries(local.backend.get('sisventas/'+domain)||{}).find(([key])=>!before.has(key)),'No se confirmó documento por interfaz; revisar mensajes/captura');
  const [key,record]=added;assert.equal(Object.keys(local.backend.get('sisventas/'+domain)).length,before.size+1);
  const item=Object.values(record.items||{})[0];assert(item);assert.equal(Number(item.qty??item.cantidad),2);assert.equal(Number(item.punit??item.precio),100);assert.equal(Number(item.costoUnitarioCompra),20);
  if(kind==='presupuesto')assert.equal(local.budgetSDKWrites.length,1);
  const saved=structuredClone(record);steps.push({name:'único documento confirmado',elapsedMs:Date.now()-startAt,key});
  if(kind==='venta')await page.getByRole('button',{name:'Cargar otra venta',exact:true}).click();await navigate(page,'Dashboard','dashboard');await navigate(page,kind==='venta'?'Detalle ventas':'Presupuestos',kind==='venta'?'detalle':'presupuesto');
  const search=page.locator(kind==='venta'?'#ventas-search':'#ppto-buscar');
  if(await search.count())await search.fill(record.id||record.numero||key);
  await page.locator(kind==='venta'?'#page-detalle.active':'#page-presupuesto.active').getByText(record.id||record.numero||key,{exact:true}).filter({visible:true}).first().waitFor();
  assert.deepEqual(local.backend.get('sisventas/'+domain+'/'+key),saved);
  for(const field of ['inventario_operativo','pagos','comisiones','ordenes_trabajo'])assert.deepEqual(local.backend.state.sisventas[field],original[field],field);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(output,kind+'-confirmed.private.png'),fullPage:false});
 }catch(error){if(page)steps.push({notification:await page.locator('#notif').getAttribute('data-messages').catch(()=>null)});if(page)await page.screenshot({path:path.join(output,kind+'-failed.private.png'),fullPage:false}).catch(()=>{});throw error;}
 finally{fs.writeFileSync(path.join(output,kind+'-steps.private.json'),JSON.stringify({kind,steps,errors,external,commits:local.backend.commits.length},null,2));await browser?.close();local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
