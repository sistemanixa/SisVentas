'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
test('loopback approved receipt bootstrap opt-in and retirement in Chrome',async()=>{
 const server=http.createServer((_req,res)=>res.end('<!doctype html><main>Orden ficticia</main>'));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({serviceWorkers:'block'});
  const origin='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',route=>route.request().url()===origin+'/'?route.continue():route.abort());
  await page.goto(origin+'/');
  await page.evaluate(()=>{
   const actor={role:'admin'};
   window.SVV4Session={bind:()=>({capture:()=>actor,current:()=>true,canOpen:()=>true,canRead:()=>true})};
   window.SVPurchaseActionPolicy={allowed:()=>true};
   window.SVPurchaseCommercial={verifyReceiptAccess:async()=>{window.checks++;}};
   window.fbDB={};window.checks=0;window.installs=0;window.retires=0;
   window.SisVentasCompras={installReceiptSession(){throw Error('Unexpected direct writer');},installApprovedReceiptSession(){window.installs++;return {};},uninstallReceiptSession(){window.retires++;}};
  });
  await page.addScriptTag({path:path.join(root,'js/core/v4/receipt-bootstrap.js')});
  const result=await page.evaluate(async()=>{
   const api=window.SVReceiptBootstrapV4.bind(window);
   const initial=await api.refresh(),enabled=await api.enableLocalApproved();
   document.dispatchEvent(new Event('sisventas:session-ended'));
   return {initial,enabled,checks:window.checks,installs:window.installs,retires:window.retires};
  });
  assert.deepEqual(result,{initial:false,enabled:true,checks:1,installs:1,retires:1});
 }finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
