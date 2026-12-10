'use strict';
// Opt-in only: full current index, existing fictional login/SDK transport.
// Run under the coordinator's heavy-QA mutex. No Java or remote Firebase.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const enabled=process.env.SV_PURCHASE_FULL_INDEX_READ_QA==='1';
const classifyPresence=require('./helpers/purchase-presence-attempt-oracle.cjs');
const observeRetiredReplay=require('./helpers/purchase-retired-replay-oracle.cjs');
for(const width of [390,1280])test('full index Purchases read lifecycle '+width,{timeout:45000,skip:!enabled},async t=>{
 assert.ok(process.env.SV_PURCHASE_FULL_INDEX_SOURCE_ROOT,'explicit frozen sourceRoot required');
 assert.equal(process.env.SV_PURCHASE_HEAVY_QA_LOCK_HELD,'1','coordinator must already own the heavy-QA mutex');
 const root=path.resolve(process.env.SV_PURCHASE_FULL_INDEX_SOURCE_ROOT),load=createRequire(path.join(root,'index.html'));
 const {chromium}=require('playwright'),{start}=load('./test/helpers/client-account-full-app-fixture.cjs');
 const Model=load('./js/core/operational-read-model.js'),Digest=load('./cotizador/sale-financial-dependencies-model.js');
 const deniedRole=load('./js/core/permission-index.js').build({tecnico:{bloqueados:['ordenes','balancecompra']}}).tecnico;
 const local=await start({route:'dashboard'});let browser;
 const originals={ordenes:{read_order:{numero:'OC-LECTURA-FICTICIA',origen:'manual',estado:'borrador',fecha:'2026-12-05',moneda:'ARS',total:10,items:[]}},listas_materiales:{},inventario_operativo:{read_product:{general:2,reservado:0,enCompra:0,consumido:0}}};
 function put(p,v){const keys=p.split('/');let node=local.state;for(const key of keys.slice(0,-1))node=node[key]??={};node[keys.at(-1)]=structuredClone(v);}
 // Actual operational planner + digest, following the native runtime seed.
 for(const domain of Model.domains){
  put('sisventas/'+domain,originals[domain]);
  for(const [key,value]of Object.entries(originals[domain]))for(const [p,v]of Object.entries(Model.plan('sisventas/'+domain+'/'+key,null,value,'fixture_read_seed')))put(p,v);
  put(Model.index+'/'+domain+'/_svCoverage',{schema:1,ready:true,baselineCount:Object.keys(originals[domain]).length,sourceHash:Digest.sourceDigest(local.state.sisventas[domain])});
 }
 const before=structuredClone(local.state.sisventas),purchasePaths=['sv_purchase_commercial_active',...Model.domains.map(domain=>Model.index+'/'+domain)];
 const installLine=fs.readFileSync(path.join(root,'js/core/firebase.js'),'utf8').split(/\r?\n/).find(line=>line.includes('window.SVPurchaseCommercial?.install'));
 assert.ok(installLine,'use actual Firebase purchase SDK installation line');
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8000);
  await page.route('**/*',route=>route.request().url().startsWith(local.url)?route.continue():route.abort());
  await page.route('**/fixture-bootstrap.js',async route=>{
   const response=await route.fetch(),body=await response.text();
   const probe=`\nwindow.__purchaseReadProbe={entries:[],paths:${JSON.stringify(purchasePaths)}};const originalSubscribe=window.fbOnValue;window.fbOnValue=(ref,next,error)=>{if(!__purchaseReadProbe.paths.includes(ref.path))return originalSubscribe(ref,next,error);const entry={path:ref.path,active:true,stops:0,inspections:0,next,error};__purchaseReadProbe.entries.push(entry);const stop=originalSubscribe(ref,next,error);return()=>{entry.stops++;entry.active=false;stop();};};`;
   const presenceProbe=`\n__purchaseReadProbe.presenceRegistrations=[];__purchaseReadProbe.presenceAttempts=[];const originalDisconnect=window.fbOnDisconnect;window.fbOnDisconnect=ref=>{if(ref?.path?.startsWith('sv_chat_presencia/'))__purchaseReadProbe.presenceRegistrations.push({path:ref.path,uid:window.currentUserUid,role:window.currentRole,sessionId:obtenerIdSesionPresencia(),at:Date.now()});return originalDisconnect(ref);};for(const [key,method]of [['fbSet','set'],['fbRemove','remove']]){const blocked=window[key];window[key]=(...args)=>{__purchaseReadProbe.presenceAttempts.push({method,args,uid:String(window.currentUserUid||''),authUid:window.fbAuth?.currentUser?.uid,at:Date.now()});return blocked(...args);};}`;
   await route.fulfill({response,body:body+probe+presenceProbe});
  });
  await page.route('**/js/core/firebase.js*',route=>route.fulfill({contentType:'application/javascript',body:'const get=window.fbGet,ref=window.fbRef;\n'+installLine+'\nexport {};'}));
  await page.route('**/fixture-start.js',async route=>{
   const response=await route.fetch(),body=await response.text(),match=body.match(/^document\.addEventListener\('DOMContentLoaded',\(\)=>\{([\s\S]*)\}\);$/);
   assert.ok(match,'existing login fixture shape changed: review rather than invent readiness');
   await route.fulfill({response,body:body+'\nwindow.__purchaseFixtureLogin=()=>{'+match[1]+'};'});
  });
  await page.goto(local.url);await page.waitForFunction(()=>window.fixtureBootReady&&document.querySelector('#page-dashboard.active'));
  await page.addScriptTag({content:'window.__observePurchaseRetiredReplay='+observeRetiredReplay.toString()+';'});
  await page.evaluate(()=>showPage('balancecompra'));await page.waitForFunction(()=>window.SisVentasCompras&&['ordenes','listas_materiales','inventario_operativo'].every(domain=>SisVentasCompras.state.loaded[domain])&&SisVentasCompras.state.purchaseCommercialPending===false);
  const count=()=>page.evaluate(()=>__purchaseReadProbe.entries.length);
  const active=()=>page.evaluate(()=>__purchaseReadProbe.entries.filter(e=>e.active).map(e=>e.path).sort());
  const assertFour=async()=>assert.deepEqual(await active(),[...purchasePaths].sort());
  await assertFour();
  assert.equal(await page.evaluate(()=>SVDataReadiness.status(['ordenes','listas_materiales','inventario_operativo']).ready),true,'only real summary delivery may complete readiness');
  const started=await count();await page.evaluate(()=>SisVentasCompras.start());assert.equal(await count(),started);
  await page.evaluate(()=>showPage('balancecompra'));await page.waitForFunction(()=>document.querySelector('#page-balancecompra.active'));await assertFour();
  await page.evaluate(()=>showPage('ordenes'));await assertFour();
  const idle=await page.evaluate(()=>({entries:__purchaseReadProbe.entries.length,reads:__moduleAudit.reads.filter(r=>__purchaseReadProbe.paths.includes(r.path)||['sv_purchase_exterior_drafts','sv_purchase_exterior_draft_ops','sv_purchase_receipts','sv_purchase_exterior_receipts'].some(root=>r.path===root||r.path.startsWith(root+'/')))}));
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(()=>({entries:__purchaseReadProbe.entries.length,reads:__moduleAudit.reads.filter(r=>__purchaseReadProbe.paths.includes(r.path)||['sv_purchase_exterior_drafts','sv_purchase_exterior_draft_ops','sv_purchase_receipts','sv_purchase_exterior_receipts'].some(root=>r.path===root||r.path.startsWith(root+'/')))})),idle,'no idle polling or new purchase reads');
  const state=()=>page.evaluate(()=>JSON.stringify({orders:SisVentasCompras.state.orders,lists:SisVentasCompras.state.lists,inventory:SisVentasCompras.state.inventory,loaded:SisVentasCompras.state.loaded,errors:SisVentasCompras.state.errors}));
  async function prepareVisibleTables(phase){
   const preparation=await page.evaluate(()=>{
    const element=document.getElementById('page-ordenes');
    // Hidden/logout surfaces intentionally defer measurements. Never make them
    // visible or invent their visual/business readiness for this oracle.
    if(document.hidden||!element?.getClientRects().length)return {visible:false,tables:0};
    if(typeof asegurarDesplazamientoTablas!=='function'||typeof inicializarGrillasEn!=='function'||typeof window.SisVentas?.prepareResizablePage!=='function')throw Error('Canonical grid preparation API unavailable');
    const tables=[...element.querySelectorAll('table')].filter(table=>table.getClientRects().length&&getComputedStyle(table).display!=='none');
    for(const table of tables){asegurarDesplazamientoTablas(table);inicializarGrillasEn(table);}
    return {visible:true,tables:tables.length};
   });
   if(preparation.visible){
    await page.waitForFunction(()=>{
     const element=document.getElementById('page-ordenes');
     if(document.hidden||!element?.getClientRects().length)return false;
     return [...element.querySelectorAll('table')].every(table=>{
      const style=getComputedStyle(table);
      if(!table.getClientRects().length||style.display==='none')return true;
      return table.dataset.svResizableReady==='1'&&!table.classList.contains('sv-columns-pending')&&!table.hasAttribute('data-sv-pending-visible-init');
     });
    });
    const idempotence=await page.evaluate(()=>{
     const element=document.getElementById('page-ordenes'),before=element.innerHTML;
     const sourceBefore=JSON.stringify({orders:SisVentasCompras.state.orders,lists:SisVentasCompras.state.lists,inventory:SisVentasCompras.state.inventory,loaded:SisVentasCompras.state.loaded,errors:SisVentasCompras.state.errors});
     const tables=[...element.querySelectorAll('table')].filter(table=>table.getClientRects().length&&getComputedStyle(table).display!=='none');
     for(const table of tables){asegurarDesplazamientoTablas(table);inicializarGrillasEn(table);}const once=element.innerHTML;
     for(const table of tables){asegurarDesplazamientoTablas(table);inicializarGrillasEn(table);}const twice=element.innerHTML;
     const sourceAfter=JSON.stringify({orders:SisVentasCompras.state.orders,lists:SisVentasCompras.state.lists,inventory:SisVentasCompras.state.inventory,loaded:SisVentasCompras.state.loaded,errors:SisVentasCompras.state.errors});
     return {firstStable:once===before,secondStable:twice===once,sameSource:sourceBefore===sourceAfter};
    });
    t.diagnostic(JSON.stringify({phase,visualPreparation:preparation,idempotence}));
    assert.deepEqual(idempotence,{firstStable:true,secondStable:true,sameSource:true},'canonical grid preparation must already be idempotent, phase='+phase);
   }else t.diagnostic(JSON.stringify({phase,visualPreparation:preparation,deferred:'hidden surface; no readiness forced'}));
  }
  async function replayRetired(phase){
   await prepareVisibleTables(phase);
   // The no-replay control and cross-turn HTML remain diagnostics. Causal
   // effects are measured below without yielding to unrelated layout jobs.
   const controlBeforeState=await state(),controlBeforeHTML=await page.locator('#page-ordenes').innerHTML();
   const controlAtomic=await page.evaluate(()=>{
    const old=__purchaseReadProbe.entries.filter(e=>!e.active),element=document.getElementById('page-ordenes'),before=element.innerHTML;
    for(const e of old){void e.next;void e.error;}
    return {inspections:old.reduce((n,e)=>n+e.inspections,0),sameDOMInCallbackTurn:before===element.innerHTML};
   });
   const controlAfterState=await state(),controlAfterHTML=await page.locator('#page-ordenes').innerHTML();
   const control={sameState:controlAfterState===controlBeforeState,sameDOM:controlAfterHTML===controlBeforeHTML,...controlAtomic};
   t.diagnostic(JSON.stringify({phase,withoutReplay:control}));
   const beforeState=await state(),html=await page.locator('#page-ordenes').innerHTML();
   const causal=await page.evaluate(()=>{
    const old=__purchaseReadProbe.entries.filter(e=>!e.active);
    return __observePurchaseRetiredReplay(window,{
     target:document.documentElement,
     readState:()=>JSON.stringify({orders:SisVentasCompras.state.orders,lists:SisVentasCompras.state.lists,inventory:SisVentasCompras.state.inventory,loaded:SisVentasCompras.state.loaded,errors:SisVentasCompras.state.errors}),
     readInspections:()=>old.reduce((n,e)=>n+e.inspections,0),readWrites:()=>__moduleAudit.writes.length,
     replay:()=>{const results=[];for(const e of old){results.push(e.next({val:()=>{e.inspections++;throw Error('Retired snapshot inspected');}}));results.push(e.error?.(Error('Late fictional error')));}return results;}
    });
   });
   const afterState=await state(),afterHTML=await page.locator('#page-ordenes').innerHTML();
   t.diagnostic(JSON.stringify({phase,causal,asyncSameState:afterState===beforeState,asyncSameDOM:afterHTML===html}));
   assert.equal(causal.inspections,0);assert.equal(causal.mutations,0);assert.equal(causal.writes,0);assert.equal(causal.sameState,true);assert.equal(causal.error,null);
   assert.equal(Object.values(causal.scheduled).every(n=>n===0),true,'retired callback scheduled deferred work, phase='+phase);
   assert.equal(afterState,beforeState);
   assert.equal(await page.evaluate(()=>__purchaseReadProbe.entries.filter(e=>!e.active).every(e=>e.stops===1)),true,'exactly one unsubscribe per retired source');
  }
  for(const field of ['epoch','revision','database']){
   await page.evaluate(field=>{if(field==='epoch')window._svOperacionesSesionEpoch=(window._svOperacionesSesionEpoch||0)+1;if(field==='revision')PERMISOS_ROLES[currentRole].indiceRevision++;if(field==='database')window.fbDB={fixture:true};document.dispatchEvent(new Event(field==='revision'?'sisventas:permissions-changed':'sisventas:session-changed'));},field);
   await page.waitForFunction(()=>['ordenes','listas_materiales','inventario_operativo'].every(d=>SisVentasCompras.state.loaded[d]));await assertFour();await replayRetired(field);
  }
  await page.evaluate(role=>{currentRole='tecnico';PERMISOS_ROLES.tecnico=role;document.dispatchEvent(new Event('sisventas:role-changed'));},deniedRole);
  assert.deepEqual(await active(),[]);assert.equal(await page.evaluate(()=>SisVentasCompras.state.orders.length),0);await replayRetired('role-denied');
  await page.evaluate(()=>{currentRole='admin';document.dispatchEvent(new Event('sisventas:role-changed'));});await page.waitForFunction(()=>SisVentasCompras.state.loaded.ordenes);await assertFour();
  await page.evaluate(()=>_bloquearInterfazSinSesion());assert.deepEqual(await active(),[]);await replayRetired('logout');
  await page.evaluate(()=>__purchaseFixtureLogin());await page.waitForFunction(()=>window.fixtureBootReady);await page.evaluate(()=>showPage('ordenes'));await page.waitForFunction(()=>SisVentasCompras.state.loaded.ordenes);await assertFour();await replayRetired('same-UID-login');
  const businessRoots=await page.evaluate(()=>__moduleAudit.reads.filter(r=>['page-ordenes','page-balancecompra'].includes(r.page)&&['sisventas','sisventas/ordenes','sisventas/listas_materiales','sisventas/inventario_operativo','sv_purchase_pending','sv_purchase_exterior_drafts','sv_purchase_exterior_draft_ops','sv_purchase_receipts','sv_purchase_exterior_receipts'].includes(r.path)));
  assert.deepEqual(businessRoots,[],'no raw purchase collection/root fallback');
  assert.deepEqual(local.writes,[]);
  const writeScope=classifyPresence(await page.evaluate(()=>({registrations:__purchaseReadProbe.presenceRegistrations,attempts:__purchaseReadProbe.presenceAttempts,writes:__moduleAudit.writes})));
  assert.deepEqual(local.state.sisventas,before);
  t.diagnostic(JSON.stringify({sourceRoot:root,width,purchaseSubscriptions:await count(),...writeScope,transport:'all writes remain blocked; self-presence attempts counted separately; not Google Auth/Rules'}));
 }finally{await browser?.close();await local.close();}
});
