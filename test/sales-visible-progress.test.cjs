const test=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {start}=require('./fixtures/commercial-full-app.cjs'),model=require('../js/core/sales-search-model.v1');
test('interior term matches accented name and keeps the complete phrase',()=>{
 const row={client:'Estéban Jiménez'};
 assert.ok(model.terms(row).includes(model.query('esteban').term));
 assert.notEqual(model.query('esteban').term,model.query('est').term);
 assert.ok(model.matches(row,model.query('esteban jimenez').text));
 assert.ok(!model.matches({client:'Estela'},'esteban'));
});
test('visible search progress and idle list after clearing',async()=>{
 const local=await start();let browser;
 try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const page=await browser.newPage({viewport:{width:390,height:900}});page.setDefaultTimeout(7000);
 await page.route('**/*',route=>route.request().url().startsWith(local.url)?route.continue():route.abort());
 await page.goto(local.url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===50);
 const field=page.locator('#ventas-search');
 await field.fill('esteban');
 const notice=page.locator('#ventas-buscando');
 assert.equal(await notice.innerText(),'Buscando ventas…');
 assert.ok(await notice.isVisible());
 await field.fill('');
 await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===50);
 assert.equal(await notice.isVisible(),false);
 assert.equal(local.backend.commits.length,0);
 }finally{await browser?.close();await new Promise(resolve=>local.server.close(resolve));}
});
