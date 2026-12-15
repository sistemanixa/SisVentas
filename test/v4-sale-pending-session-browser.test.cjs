'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {start}=require('./helpers/v4-sale-pending-browser.fixture.cjs');
test('V4-58 recarga real conserva venta pendiente por base y UID sin reenviar',{timeout:45000},async()=>{
 const local=await start();let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),external=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{if(route.request().url().startsWith(local.url+'/'))return route.continue();external.push(route.request().url());return route.abort();});
  async function open(query='base=A&uid=u'){await page.goto(local.url+'/?'+query);await page.bringToFront();await page.waitForFunction(()=>window.qaReady===true&&document.hidden===false&&document.visibilityState==='visible');}
  const storage=()=>page.evaluate(()=>Object.entries(sessionStorage).sort(([a],[b])=>a.localeCompare(b)));
  const physical=local.f.backend.get('sisventas/inventario_operativo'),history=local.f.backend.get('sisventas/ventas/historic'),commissions=local.f.backend.get('sisventas/comisiones');
  await open();await page.getByRole('button',{name:'Crear venta ficticia',exact:true}).click();
  await page.waitForFunction(()=>{if(window.qaError)throw Error('Sale harness failed before pending: '+JSON.stringify({error:qaError,visible:SVForegroundSession.isVisible(),hidden:document.hidden,storageKeys:Object.keys(sessionStorage)}));return SVLaborWriteRecovery.state()?.status==='unknown';}).catch(async e=>{throw Error(JSON.stringify({message:e.message,errors,external,requests:local.requests.map(r=>r.path),commits:local.f.backend.commits.length,diag:await page.evaluate(()=>({error:window.qaError,result:!!window.qaResult,stored:sessionStorage.length,status:SVLaborWriteRecovery.state()?.status}))}));});
  const pending=await page.evaluate(()=>SVLaborWriteRecovery.state()),stored=await storage();assert(stored.length>=2);
  assert.equal(local.f.backend.commits.length,1);const receipt=structuredClone(local.f.backend.get('sv_labor_receipts/'+pending.id));assert(receipt);assert.equal(receipt.actorUid,'u');
  const networkBefore=local.requests.length;
  await open('base=B&uid=u');
  assert.deepEqual(await page.evaluate(async id=>({restored:SVLaborWriteRecovery.restore(),checked:await SVLaborWriteRecovery.check(id),create:SVSaleWriter.hasPendingCreate()}),pending.id),{restored:null,checked:{status:'none'},create:false});
  assert.deepEqual(await storage(),stored);assert.equal(local.requests.length,networkBefore);
  await open('base=A&uid=foreign');
  assert.deepEqual(await page.evaluate(async id=>({restored:SVLaborWriteRecovery.restore(),checked:await SVLaborWriteRecovery.check(id),create:SVSaleWriter.hasPendingCreate()}),pending.id),{restored:null,checked:{status:'none'},create:false});
  assert.deepEqual(await storage(),stored);assert.equal(local.requests.length,networkBefore);
  await open();assert.equal(await page.evaluate(()=>SVLaborWriteRecovery.restore().id),pending.id);
  const consult=async()=>{
   const response=page.waitForResponse(r=>r.url()===local.url+'/laboral/operacion');
   await page.getByRole('button',{name:'Consultar operación',exact:true}).click();
   return response;
  };
  local.recoveryError(true);const unavailable=await consult();
  assert.equal(unavailable.status(),503);assert.match((await unavailable.json()).mensaje,/Synthetic unavailable recovery/);
  await page.waitForFunction(()=>SVLaborWriteRecovery.state()?.status==='unknown');
  assert.deepEqual(await storage(),stored);assert.equal(local.f.backend.commits.length,1);
  local.recoveryError(false);await page.reload();await page.waitForFunction(()=>window.qaReady===true);
  assert.equal(await page.evaluate(()=>SVLaborWriteRecovery.restore().id),pending.id);
  const confirmed=await consult();assert.equal((await confirmed.json()).status,'confirmed');
  await page.waitForFunction(()=>!SVLaborWriteRecovery.state());
  await page.getByRole('button',{name:'Crear venta ficticia',exact:true}).click();await page.waitForFunction(()=>qaResult?.fbKey||qaError);
  assert.equal(await page.evaluate(()=>qaError),null);const saved=await page.evaluate(()=>qaResult);
  assert.equal(saved.id,'V-FIXTURE');assert.equal(saved.items[0].costoTotalCompra,80);assert.equal(saved.total,274);
  assert.equal((await storage()).length,0);assert.equal(local.f.backend.commits.length,1);
  assert.equal(Object.keys(local.f.backend.get('sisventas/ventas')).length,2);assert.equal(Object.keys(local.f.backend.get('sisventas/pagos')).length,0);
  assert.deepEqual(local.f.backend.get('sv_labor_receipts/'+pending.id),receipt);
  assert.deepEqual(local.f.backend.get('sisventas/inventario_operativo'),physical);assert.deepEqual(local.f.backend.get('sisventas/ventas/historic'),history);assert.deepEqual(local.f.backend.get('sisventas/comisiones'),commissions);
  assert.equal(local.requests.filter(r=>r.path==='/laboral/escritura').length,1);assert.equal(local.requests.filter(r=>r.path==='/laboral/operacion').length,2);
  assert(local.requests.every(r=>r.base==='A'&&r.uid==='u'));assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await context.close();
 }finally{await browser?.close();await local.close();}
});
