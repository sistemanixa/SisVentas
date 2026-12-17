'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright');
const {executablePath}=require('./helpers/chromium-executable.cjs');
const root=path.resolve(__dirname,'..');
const {build}=require('../scripts/v4-offline-manifest.cjs');
const {inventory,summary}=build(require('../scripts/deploy-secure-hosting.cjs').files());
const sha=b=>createHash('sha256').update(b).digest('hex');
const local=file=>fs.readFileSync(path.join(root,file));
const byPath=new Map(inventory.filter(r=>r.url).map(r=>['/'+r.file,r]));
const asset='js/modules/product-url-import.js',late='js/modules/purchase-orders.js';
const urlOf=file=>byPath.get('/'+file).url;
test('V4 actualiza mismo URL, conserva cachés ajenas y usa bytes integrados sin red',{timeout:120000},async t=>{
 assert.equal(summary.changed,false);
 let updated=false;
 const previous='sisventas-v4.0.0',active=previous+'-'+summary.fingerprint;
 const oldWorker="self.addEventListener('install',e=>e.waitUntil(caches.open('sisventas-v4.0.0').then(c=>c.addAll("+JSON.stringify([urlOf(asset),urlOf(late)])+")).then(()=>self.skipWaiting())));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));";
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),name=u.pathname;
  res.setHeader('Cache-Control','no-cache');
  res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; worker-src 'self'; script-src 'self'");
  if(name==='/probe'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>V4 QA local</title>');}
  if(name==='/sw.js'){res.setHeader('Content-Type','application/javascript');return res.end(updated?local('sw.js'):oldWorker);}
  const row=byPath.get(name==='/'?'/index.html':name);
  if(!row){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',/\.m?js$/.test(name)?'application/javascript':name.endsWith('.css')?'text/css':'application/octet-stream');
  if(!updated){res.setHeader('Cache-Control','public,max-age=86400');return res.end('/* versión anterior */');}
  res.end(local(row.file));
 });
 const closeServer=async()=>{if(server.listening){const done=new Promise(r=>server.close(r));server.closeAllConnections();await done;}};
 t.after(closeServer);
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:executablePath(chromium),args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 t.after(()=>browser.close());
 const context=await browser.newContext({serviceWorkers:'allow'});
 const tab=await context.newPage();await tab.goto(origin+'/probe');
 const foreign=['sisventas-v4.0.0-notas','sisventas-v3.24.3','sisventas-scope:%2Fotro%2F:sisventas-v4.0.0','comprobantes'];
 await tab.evaluate(async({foreign,url})=>{
  const controlled=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',()=>r(),{once:true}));
  await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
  await controlled;
  for(const k of foreign){const cache=await caches.open(k);await cache.put(url,new Response('ajena'));await cache.put('/js/missing.js',new Response('ajena'));}
 },{foreign,url:urlOf(asset)});
 assert.match(await tab.evaluate(async url=>(await (await caches.open('sisventas-v4.0.0')).match(url)).text(),urlOf(asset)),/anterior/);
 updated=true;
 const info=await tab.evaluate(async({foreign,active,asset,late})=>{
  const reg=await navigator.serviceWorker.ready;
  const changed=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',()=>r(),{once:true}));
  await reg.update();await changed;await navigator.serviceWorker.ready;
  const worker=navigator.serviceWorker.controller;
  if(worker.state!=='activated')await new Promise((resolve,reject)=>{
   const observe=()=>{if(worker.state==='activated')resolve();if(worker.state==='redundant')reject(Error('Worker retirado'));};
   worker.addEventListener('statechange',observe);observe();
  });
  const names=await caches.keys(),cache=await caches.open(active);
  return {names,count:(await cache.keys()).length,late:!!await cache.match(late),foreign:await Promise.all(foreign.map(async k=>(await (await caches.open(k)).match(asset)).text()))};
 },{foreign,active,asset:urlOf(asset),late:urlOf(late)});
 t.diagnostic(JSON.stringify(info));assert.ok(!info.names.includes(previous));assert.ok(info.names.includes(active));assert.deepEqual(info.foreign,foreign.map(()=> 'ajena'));
 assert.equal(info.count,summary.shell);assert.equal(info.late,false);
 function digest(url){return tab.evaluate(async u=>{
  const response=await fetch(u,{cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await response.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
 },url);}
 assert.equal(await digest(urlOf(late)),sha(local(late)));
 await closeServer();await context.setOffline(true);
 const checked=[asset,late,'js/app.v4.0.0.js','js/core/sale-economics-model.v1.js','js/core/data-readiness.js','js/core/private-finance-model.js','personal-finance.html','index.html'];
 for(const file of checked){t.diagnostic(file);assert.equal(await digest(urlOf(file)),sha(local(file)),file);}
 await assert.rejects(digest('/js/missing.js'),/Failed to fetch/);
 t.diagnostic(JSON.stringify({active,foreign,count:info.count,offlineSHA:checked,browser:browser.version()}));
});
