'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const root=path.resolve(process.env.SV_RELEASE_ROOT||path.join(__dirname,'..'));
const load=createRequire(path.join(root,'index.html'));
const {start}=load('./test/helpers/cold-sale-local.cjs');
const {apply}=load('./test/helpers/labor-ui-flow.cjs');
const Operational=load('./js/core/operational-read-model');
const Financial=load('./cotizador/sale-financial-dependencies-model');
const Permissions=load('./js/core/permission-index');
const {chromium}=load('playwright');
const output=process.env.SV_RELEASE_QA_OUT;
if(output)fs.mkdirSync(output,{recursive:true});
const visibleLayer='.sv-load-status-layer:visible';
const near=(a,b,tolerance=4)=>Math.abs(a-b)<=tolerance;
async function nav(page,id){
 await page.evaluate(target=>window.showPage(target),id);
 await page.locator('#page-'+id+'.active').waitFor({state:'visible'});
}
async function capture(page,name,width){
 if(output)await page.screenshot({path:path.join(output,name+'-'+width+'.png'),animations:'disabled'});
}
for(const width of [390,1280])test('historial Compras conserva posición, foco y suscripciones en '+width,{timeout:120000},async t=>{
 const local=await start(root,{count:4,currentPrices:true});
 const origin=new URL(local.url).origin;
 const roleConfig=Permissions.build({admin:{bloqueados:[],permitidos:['balancecompra','ordenes','actualizadorprecios','configuracion']}});
 const applyPaths={
  'sv_permisos/admin':roleConfig.admin,
  'sisventas/config/permisos/admin':roleConfig.admin
 };
 const purchasing=load('./test/helpers/purchase-preparation-native-data.cjs')(true);
 const draftList=structuredClone(purchasing.listas_materiales.list);
 const reviewed=draftList.simuladorParaguay;
 delete draftList.simuladorParaguay;
 Object.assign(draftList,{numero:'LM-41001',nombreLista:'Preparación ficticia exterior',ventaFbKey:'S0'});
 const generic={...structuredClone(draftList),numero:'LM-41002',nombreLista:'Venta genérica ficticia',ventaFbKey:'S1'};
 applyPaths['sisventas/listas_materiales/qa_exterior_active']=draftList;
 applyPaths['sisventas/listas_materiales/qa_exterior_generic']=generic;
 applyPaths['sv_purchase_exterior_drafts/qa_exterior_active']={schema:1,flow:'exterior-direct',revision:1,
  operationId:'qa_draft_active',actorUid:'u',status:'draft',updatedAt:1,sourceReadRevision:0,simulator:reviewed};
 const add=(key,list,status,ts)=>{
  applyPaths['sisventas/listas_materiales/'+key]={...structuredClone(draftList),...list,ts};
  if(status)applyPaths['sv_purchase_exterior_drafts/'+key]={...structuredClone(applyPaths['sv_purchase_exterior_drafts/qa_exterior_active']),status};
 };
 add('qa_completed',{nombreLista:'Compra completada ficticia',estado:'cerrada',exteriorCloseOperationId:'qa_close'},'committed',50);
 for(let i=0;i<12;i++)add('qa_history_'+i,{nombreLista:'Preparación activa '+i},'draft',100-i);
 for(let i=0;i<5;i++)add('qa_discarded_'+i,{nombreLista:'Preparación descartada '+i},'discarded',100-i);
 for(let i=0;i<4;i++)add('qa_cancel_'+i,{nombreLista:'Cancelación '+i,estado:'cancelada',exteriorCanceladoEn:1},null,200-i);
 const importedItems=draftList.items.map(item=>({...item,
  origenVentaItem:{...item.origenVentaItem,origenCompra:'Paraguay',costoUnitarioCompra:100}}));
 add('qa_import_local',{nombreLista:'Importado local excluido',estado:'cerrada',origen:'venta',items:importedItems},null,99);
 apply(local.backend.state,applyPaths);
 for(const domain of Operational.domains){
  const fixtures=local.backend.state.sisventas?.[domain]||null;
  const rows=Object.fromEntries(Object.entries(fixtures||{}).map(([key,value])=>[key,Operational.summary(domain,value)]));
  rows._svCoverage={schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash:Financial.sourceDigest(fixtures)};
  applyPaths['sisventas/compras_resumen/'+domain]=rows;
 }
 apply(local.backend.state,applyPaths);
 let browser,page;
 const writeAttempts=[],pageErrors=[],failed=[],assetLoads=[];
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)});
  page=await browser.newPage({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
  page.on('pageerror',error=>pageErrors.push(error.message));
  page.on('response',res=>{const u=new URL(res.url());if(u.origin===origin&&res.status()>=400)failed.push([u.pathname,res.status()]);if(u.origin===origin&&u.pathname==='/js/modules/purchase-orders.js')assetLoads.push(res.status());});
  await page.routeWebSocket('**/*',socket=>socket.close());
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.method()!=='GET'&&request.method()!=='HEAD'){
    writeAttempts.push({method:request.method(),path:url.pathname});
    return route.abort();
   }
   return url.origin===origin?route.continue():route.abort();
  });
  await page.goto(local.url);
  await page.locator('#screen-app.visible').waitFor();
  await page.locator('#screen-loading').waitFor({state:'hidden'});
  await page.locator('#page-detalle.active').waitFor({state:'visible'});
  await page.evaluate(()=>{window.__readOnlyPurchaseWriteAttempts=0;});
  const releaseSources=()=>page.evaluate(()=>{
   __moduleAuditSourceControl.release('productos');
   __moduleAuditSourceControl.release('empleados');
  });

  await page.evaluate(async()=>{
   const permissions=(await window.fbGet(window.fbRef(window.fbDB,'sisventas/config/permisos'))).val();
   window.aplicarPermisosRolesGuardados(permissions);
   if(!Number.isSafeInteger(window.PERMISOS_ROLES?.admin?.indiceRevision))throw Error('Falta la revisión del rol ficticio');
   const observers=new Map(),values=new Map();
   window.__qaPurchaseTransport={
    listeners:()=>[...observers.values()].flatMap(entries=>[...entries].map(entry=>entry.path)),
    publish(path,value){
     values.set(path,structuredClone(value));
     const entries=[...(observers.get(path)||[])];
     for(const entry of entries)queueMicrotask(()=>{if(entry.live)entry.send();});
     return entries.length;
    },
    value:path=>structuredClone(values.get(path)),
    visibility(hidden){
     Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
     document.dispatchEvent(new Event('visibilitychange'));
    }
   };
   function observe(ref,next,error){
    if(!/^sv_purchase_exterior_drafts\/.+\/(status|simulator)$/.test(ref.path))return window.fbOnValue(ref,next,error);
    const entries=observers.get(ref.path)||new Set();
    const entry={path:ref.path,live:true,send:()=>next({val:()=>structuredClone(values.get(ref.path))})};
    entries.add(entry);observers.set(ref.path,entries);
    const stop=window.fbOnValue(ref,snapshot=>{
     if(!entry.live)return;
     if(!values.has(ref.path))values.set(ref.path,structuredClone(snapshot.val()));
     entry.send();
    },error);
    return ()=>{entry.live=false;entries.delete(entry);if(!entries.size)observers.delete(ref.path);stop();};
   }
   const sdk={ref:window.fbRef,get:window.fbGet,onValue:observe,
    async update(){window.__readOnlyPurchaseWriteAttempts++;throw Error('Escritura bloqueada en fixture visual');}};
   window.SVPurchaseCommercial.install(sdk);
   window.SVPurchaseExteriorDirect.install(sdk);
   await window.SVSessionAssets.load('compras');
   if(typeof window.SisVentasCompras?.start!=='function')throw Error('No inició el módulo real de Compras');
   await window.SisVentasCompras.start();
  });
  assert.deepEqual(assetLoads,[200],'el módulo lazy debe llegar por HTTP');
  await nav(page,'balancecompra');
  const purchaseLoad=page.locator(visibleLayer).getByRole('status');
  await purchaseLoad.waitFor();
  assert.equal(await page.locator(visibleLayer).count(),1);
  const purchaseRect=await purchaseLoad.boundingBox();
  assert.ok(purchaseRect&&near(purchaseRect.x+purchaseRect.width/2,width/2)
   &&near(purchaseRect.y+purchaseRect.height/2,page.viewportSize().height/2),'carga de Compras centrada');
  assert.equal(await page.evaluate(()=>SVDataReadiness.statusFor('balancecompra').ready),false);
  await capture(page,'compras-pendiente',width);
  await releaseSources();
  await page.waitForFunction(()=>SVDataReadiness.statusFor('balancecompra').ready);
  await purchaseLoad.waitFor({state:'hidden'});
  const balance=page.locator('#page-balancecompra [data-exterior-tabs]');
  const active=balance.getByRole('tab',{name:'Compras en curso',exact:true});
  const lists=balance.getByRole('tab',{name:'Solicitudes y listas',exact:true});
  await active.waitFor();
  assert.equal(await balance.getByRole('tab').count(),2);
  assert.equal(await active.getAttribute('aria-selected'),'true');
  const current=balance.locator('[data-bc-fold="active"]');
  const completed=balance.locator('[data-bc-fold="finished"]');
  const history=current;
  const purchase=current.locator('[data-exterior-draft-key="qa_exterior_active"]');
  await purchase.waitFor();
  await purchase.scrollIntoViewIfNeeded();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.match(await purchase.locator(':scope > h3.bc-card-title').innerText(),/Preparación ficticia exterior/);
  assert.equal(await current.locator('[data-exterior-draft-key]').count(),13);
  assert.equal(await completed.locator('[data-exterior-draft-key]').count(),1);
  assert.equal(await balance.locator('[data-bc-fold="discarded"]').count(),0);
  assert.equal(await balance.getByText(/Preparación descartada/).count(),0);
  await completed.locator(':scope > summary.bc-section-title').click();
  assert.equal(await history.locator('[data-exterior-draft-key]').count(),13);
  assert.equal(await balance.getByText('Importado local excluido').count(),0);
  assert.equal(await balance.getByText('Venta genérica ficticia').count(),0);
  const focus=history.locator('[data-exterior-draft-key="qa_history_2"]');
  await focus.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>__qaPurchaseTransport.listeners().includes('sv_purchase_exterior_drafts/qa_history_2/simulator'));
  const cost=focus.locator('.bc-cost-detail > summary');
  await cost.click();
  await focus.locator('[data-rename-list]').focus();
  const inspect=anchorKey=>page.evaluate(key=>{
   const card=document.querySelector('[data-exterior-draft-key="qa_history_2"]');
   const scroll=document.querySelector('.content');
   const scroller=scroll&&scroll.scrollHeight>scroll.clientHeight?scroll:document.scrollingElement;
   const bounds=scroller===document.scrollingElement?{top:0,bottom:innerHeight}:scroller.getBoundingClientRect();
   const header=document.querySelector('.topbar');
   const top=Math.max(0,bounds.top,header?.getBoundingClientRect().bottom||0);
   const bottom=Math.min(innerHeight,bounds.bottom);
   const cards=[...document.querySelectorAll('[data-exterior-draft-key]')];
   const first=key?cards.find(el=>el.dataset.exteriorDraftKey===key):cards.find(el=>{
    const r=el.getBoundingClientRect();
    return Math.min(r.bottom,bottom)-Math.max(r.top,top)>=8;
   });
   return {cardTop:card.getBoundingClientRect().top,anchor:first?.dataset.exteriorDraftKey,anchorTop:first?.getBoundingClientRect().top,
    offset:scroller.scrollTop,open:card.querySelector('.bc-cost-detail')?.open,
    completeOpen:document.querySelector('[data-bc-fold="finished"]').open};
  },anchorKey);
  const before=await inspect();
  assert.ok(before.offset>0&&before.open&&before.completeOpen,JSON.stringify(before));
  console.log(JSON.stringify({width,phase:'baseline',...before}));
  const focusNode=await page.evaluateHandle(()=>document.activeElement);
  const cardNode=await focus.elementHandle();
  const simulatorPath='sv_purchase_exterior_drafts/qa_history_2/simulator';
  await page.waitForFunction(path=>__qaPurchaseTransport.value(path)?.version===6,simulatorPath);
  const event=await page.evaluate(path=>{
   const entries=__qaPurchaseTransport.listeners().filter(value=>value.endsWith('/simulator'));
   const cardFor=ref=>document.querySelector('[data-exterior-draft-key="'+ref.split('/')[1]+'"]');
   const focusTop=cardFor(path).getBoundingClientRect().top;
   const earlier=entries.find(ref=>__qaPurchaseTransport.value(ref)?.version===6&&
    (cardFor(ref)?.getBoundingClientRect().top??Infinity)<focusTop);
   const updatePath=earlier||path;
   const oldValue=__qaPurchaseTransport.value(updatePath);
   const value={...oldValue,parameters:{...oldValue.parameters,usd:1234},
    result:{...oldValue.result,orderTotal:54321}};
   const subscribers=__qaPurchaseTransport.publish(updatePath,value);
   return {subscribers,updatePath,value,aboveFocus:!!earlier};
  },simulatorPath);
  assert.equal(event.subscribers,1);
  await page.waitForFunction(({updatePath})=>{
   const key=updatePath.split('/')[1],card=document.querySelector('[data-exterior-draft-key="'+key+'"]');
   return /54.321/.test(card?.innerText||'');
  },event);
  const after=await inspect(before.anchor);
  console.log(JSON.stringify({width,phase:'changed-snapshot',path:event.updatePath,aboveFocus:event.aboveFocus,...after}));
  assert.equal(after.anchor,before.anchor);
  assert.ok(Math.abs(after.anchorTop-before.anchorTop)<=3);
  assert.ok(after.open&&after.completeOpen);
  assert.equal(await cardNode.evaluate(node=>node===document.querySelector('[data-exterior-draft-key="qa_history_2"]')),true);
  assert.equal(await focusNode.evaluate(node=>node===document.activeElement),true);
  const problems=[];
  const verifyPosition=async phase=>{
   const actual=await inspect(after.anchor);
   const report={width,phase,offset:actual.offset,anchor:actual.anchor,
    anchorDelta:actual.anchorTop-after.anchorTop,cardDelta:actual.cardTop-after.cardTop};
   console.log(JSON.stringify(report));
   try{
    assert.deepEqual([actual.offset,actual.anchor,actual.open,actual.completeOpen],
     [after.offset,after.anchor,after.open,after.completeOpen]);
    assert.ok(Math.abs(report.anchorDelta)<=3&&Math.abs(report.cardDelta)<=3,JSON.stringify(report));
    assert.equal(await focusNode.evaluate(node=>node===document.activeElement),true);
    assert.equal(await cardNode.evaluate(node=>node===document.querySelector('[data-exterior-draft-key="qa_history_2"]')),true);
   }catch(error){problems.push(Error(phase,{cause:error}));}
  };
  await page.evaluate(()=>__qaPurchaseTransport.visibility(true));
  await page.waitForFunction(()=>__qaPurchaseTransport.listeners().length===0);
  console.log(JSON.stringify({width,phase:'hidden',listeners:0}));
  await page.evaluate(()=>__qaPurchaseTransport.visibility(false));
  await page.waitForFunction(path=>__qaPurchaseTransport.listeners().includes(path),simulatorPath);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await verifyPosition('resume');
  const changed=await page.evaluate(({updatePath,value})=>__qaPurchaseTransport.publish(updatePath,value),event);
  assert.equal(changed,1);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await verifyPosition('identical-snapshot');
  const scrollTo=top=>page.evaluate(value=>{
   const content=document.querySelector('.content');
   const scroller=content&&content.scrollHeight>content.clientHeight?content:document.scrollingElement;
   scroller.scrollTop=value;
  },top);
  await scrollTo(0);
  await page.waitForFunction(path=>!__qaPurchaseTransport.listeners().includes(path),simulatorPath);
  await scrollTo(after.offset);
  await page.waitForFunction(path=>__qaPurchaseTransport.listeners().includes(path),simulatorPath);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await verifyPosition('viewport-return');
  await capture(page,'historial-compras-scroll',width);
  await lists.click();
  assert.equal(await lists.getAttribute('aria-selected'),'true');
  await page.waitForFunction(()=>__qaPurchaseTransport.listeners().length===0);
  await capture(page,'historial-solicitudes',width);
  await active.click();
  await page.waitForFunction(()=>__qaPurchaseTransport.listeners().some(ref=>ref.endsWith('/status')));
  await page.evaluate(()=>{
   window._svOperacionesSesionEpoch=(window._svOperacionesSesionEpoch||0)+1;
   document.dispatchEvent(new Event('sisventas:session-ended'));
  });
  await page.waitForFunction(()=>__qaPurchaseTransport.listeners().length===0);
  assert.equal(await cardNode.evaluate(node=>node.isConnected),false);
  if(problems.length)throw new AggregateError(problems,problems.map(error=>error.message+': '+error.cause?.message).join(' | '));
  assert.equal(await page.evaluate(()=>window.__readOnlyPurchaseWriteAttempts),0);
  assert.deepEqual(writeAttempts,[],'el recorrido visual no intenta escrituras');
  assert.deepEqual(pageErrors,[]);
 }catch(error){
  if(page){await capture(page,'fallo',width).catch(()=>{});const context=await page.evaluate(()=>({active:document.querySelector(".page.active")?.id,access:window.SisVentas?.Access?.resolvePage("balancecompra"),notes:window.__moduleAudit?.notes,refs:window.__moduleAudit?.reads?.slice(-15),pending:window.__moduleAuditSourceControl?.pending(),readiness:window.SVDataReadiness?.statusFor?.("balancecompra")})).catch(()=>null);console.error(JSON.stringify({width,pageErrors,writeAttempts,failed,assetLoads,context,url:page.url()}));}
  throw error;
 }finally{
  try{await browser?.close();}finally{await new Promise(resolve=>local.server.close(resolve));}
 }
});
