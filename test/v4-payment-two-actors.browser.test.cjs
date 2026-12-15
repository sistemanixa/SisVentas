'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {create}=require('./helpers/payment-two-actors-http.cjs');
async function openAccount(page,url){
 await page.goto(url);await page.locator('#cc-tbody tr').nth(49).waitFor();
 await page.locator('#cc-filtro-todos').click();await page.locator('#cc-buscador').fill('remoto');
 const row=page.locator('#cc-tbody tr').filter({hasText:'Cliente remoto'});await row.waitFor();await row.click();
 await page.locator('#cc-detail').waitFor({state:'visible'});
 // openDetail reveals the shell before awaiting the real statement. Wait for
 // its exact identity AND for both genuine loading fences to be released.
 await page.locator('#page-cuentacorriente:not([inert]) #cc-detail:not([inert]) #cc-nombre').filter({hasText:/^Cliente remoto$/}).waitFor({state:'visible'});
 assert.equal(await page.locator('#cc-nombre').textContent(),'Cliente remoto');
}
async function enterPayment(page,amount){
 await page.getByRole('button',{name:'Registrar pago de cuenta',exact:true}).click();
 await page.locator('#modal-pago-cuenta').waitFor({state:'visible'});
 await page.locator('#ccp-monto').fill(amount);await page.locator('#ccp-medio').selectOption('Efectivo');
}
test('V4-05/06 operator Account UI: two identities compete for last cent, one receipt and exact unchanged economics', {timeout:60000},async()=>{
 const f=await create(),before=structuredClone(f.backend.get('sisventas')),errors=[],outside=[];let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const a=await browser.newContext({viewport:{width:1280,height:900}}),b=await browser.newContext({viewport:{width:1280,height:900}});
  // External requests are denied, never forwarded to Firebase or any real service.
  for(const context of [a,b]){await context.route('**/*',route=>{if(route.request().url().startsWith(f.url+'/'))return route.continue();outside.push(route.request().url());return route.abort();});context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));}
  const pa=await a.newPage(),pb=await b.newPage();
  await pa.bringToFront();await openAccount(pa,f.url+'/?actor=a');await enterPayment(pa,'99.99');
  const partial=pa.waitForResponse(r=>r.url().endsWith('/cobranzas/operacion')&&r.request().method()==='POST');
  await pa.getByRole('button',{name:'Registrar e imputar',exact:true}).click();assert.equal((await partial).status(),200);
  assert.equal(f.backend.get('sisventas/ventas/s120/totalPagado'),99.99);
  await pa.reload();await openAccount(pa,f.url+'/?actor=a');await enterPayment(pa,'0.01');
  await pb.bringToFront();await openAccount(pb,f.url+'/?actor=b');await enterPayment(pb,'0.01');
  f.armRace();const responses=[pa,pb].map(p=>p.waitForResponse(r=>r.url().endsWith('/cobranzas/operacion')&&r.request().method()==='POST'));
  // Each real form generates its own intent/key. The fixture only synchronizes arrival.
  await pa.bringToFront();await pa.getByRole('button',{name:'Registrar e imputar',exact:true}).click();
  await pb.bringToFront();await pb.getByRole('button',{name:'Registrar e imputar',exact:true}).click();
  const statuses=await Promise.all(responses.map(async r=>(await r).status()));assert.equal(statuses.filter(s=>s===200).length,1);assert.equal(statuses.filter(s=>s>=400).length,1);
  assert.equal(f.events.length,3);const finals=f.events.slice(1);assert.deepEqual(new Set(finals.map(e=>e.uid)),new Set(['u','payment_b']));assert.notEqual(finals[0].body.id,finals[1].body.id);
  assert.equal(finals.filter(e=>e.status===409).length,1);assert.match(finals.find(e=>e.status===409).error,/saldo.*cambi[oó]/i);
  const winner=finals.find(e=>e.status===200),loser=finals.find(e=>e.status!==200),receipt=structuredClone(f.backend.get('sv_labor_receipts/'+winner.body.id));
  assert(receipt);assert.equal(receipt.actorUid,winner.uid);assert.equal(f.backend.get('sv_labor_receipts/'+loser.body.id),null);
  const payments=Object.values(f.backend.get('sisventas/pagos')).filter(p=>p.ventaFbKey==='s120');assert.equal(payments.length,2);assert.deepEqual(payments.map(p=>Math.round(p.monto*100)).sort((a,b)=>a-b),[1,9999]);
  assert.equal(f.backend.get('sisventas/ventas/s120/totalPagado'),100);assert.equal(f.backend.get('sisventas/ventas/s120/estadoPago'),'pago_total');
  for(const field of ['total','items','responsableUid'])assert.deepEqual(f.backend.get('sisventas/ventas/s120')[field],before.ventas.s120[field]);
  for(const field of ['inventario_operativo','ctaemp','comisiones','gastos','sentinel'])assert.deepEqual(f.backend.get('sisventas/'+field),before[field]??null,field);
  const commits=f.backend.commits.length;assert.equal(commits,2,'Un commit por cobro aceptado, ninguno por el intento perdedor');
  // Return through a fresh real UI load; it must reflect the shared confirmed balance.
  for(const [page,key]of [[pa,'a'],[pb,'b']]){await page.bringToFront();await openAccount(page,f.url+'/?actor='+key);assert.match(await page.locator('#cc-cobrado').textContent(),/100/);assert.match(await page.locator('#cc-saldo').textContent(),/\$\s*0(?:[,.]00)?/);}
  assert.equal(f.backend.commits.length,commits);assert.deepEqual(f.backend.get('sv_labor_receipts/'+winner.body.id),receipt);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
 }finally{await browser?.close();await f.close();}
});
