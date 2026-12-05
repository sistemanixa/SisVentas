'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{start}=require('../scripts/dev-collections-indexed.cjs');
for(const width of [390,1280])test('unknown RTDB balance survives navigation and retry without reload '+width,{timeout:30000},async()=>{
 const local=await start();let browser;
 try{
  const root=local.backend.state.sv_commercial_pages.v1;
  for(const row of Object.values(root.pages.all.payments))if(row.key==='p119')delete row.balanceAfterCents;
  delete root.records.payments.p119.balanceAfterCents;
  const before=structuredClone(local.backend.state.sisventas);
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width,height:900}});await page.goto(local.url,{waitUntil:'domcontentloaded'});
  await page.locator('#pagos-tbody tr').nth(49).waitFor();
  const first=page.locator('#pagos-tbody tr').filter({hasText:'Persona ficticia 119'});
  const balance=first.locator('td').nth(5);
  async function assertUnknownBalance(){
   await balance.waitFor({state:'attached'});
   assert.equal(await balance.textContent(),'—','El saldo desconocido conserva el guion en el DOM');
   await balance.scrollIntoViewIfNeeded();
   await balance.waitFor({state:'visible'});
   assert.equal(await balance.innerText(),'—','El saldo desconocido es visible tras desplazar la grilla');
  }
  await assertUnknownBalance();
  for(let i=0;i<2;i++){
   await page.evaluate(async()=>{fixtureRoute='detalle';document.dispatchEvent(new Event('sisventas:page-changed'));fixtureRoute='cobranzas';document.dispatchEvent(new Event('sisventas:page-changed'));await SVCommercialPagesHost.ensure();});
   await page.locator('#pagos-tbody tr').nth(49).waitFor();await assertUnknownBalance();
  }
  await page.locator('#cob-buscador').fill('ficticia 119');await page.waitForFunction(()=>document.querySelectorAll('#pagos-tbody tr').length===1);
  await assertUnknownBalance();await page.evaluate(()=>SVCommercialPagesHost.refresh());
  await first.waitFor();await assertUnknownBalance();
  await page.screenshot({path:'C:/SisVentas/tmp/collections20-unknown-balance-'+width+'.png'});
  assert.equal(local.backend.commits.length,0);assert.deepEqual(local.backend.state.sisventas,before);assert(!local.measures.some(x=>/^sisventas\/(pagos|ventas)$/.test(x.path)));
 }finally{await browser?.close();local.server.closeAllConnections();await new Promise(r=>local.server.close(r));}
});
