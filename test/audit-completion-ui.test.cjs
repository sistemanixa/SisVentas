'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright'),{start}=require('./fixtures/audit-completion-demo.cjs');
for(const width of [390,768,1280])test('revisión final local '+width+': módulos reales, resultados visibles y sin red exterior',async()=>{
 const demo=await start();let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width,height:1000}}),external=[],errors=[];
  page.on('request',r=>{if(!r.url().startsWith(demo.url))external.push(r.url());});page.on('pageerror',e=>errors.push(e.message));
  await page.goto(demo.url);
  for(const name of ['Probar regreso a Productos y Dashboard','Probar cinco eventos sin comisión','Interrumpir y recuperar una recepción']){
   const responsePromise=page.waitForResponse(r=>r.url()===demo.url+'trial'&&r.request().method()==='POST');
   await page.getByRole('button',{name,exact:true}).click();
   const response=await responsePromise,value=await response.json();
   assert.equal(response.status(),200,name+': '+JSON.stringify(value));
   assert.equal(typeof value.title,'string',name+': falta resultado');
   await page.getByRole('status').filter({hasText:value.title}).waitFor();
   assert.equal(await page.getByRole('button',{name,exact:true}).isEnabled(),true);
  }
  await page.getByText('Recepción recuperada con un solo ingreso de stock').waitFor();
  assert.equal(await page.locator('.metrics b').count(),9);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(r=>demo.server.close(r));}
});
