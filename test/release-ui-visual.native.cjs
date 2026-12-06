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
assert.ok(output,'SV_RELEASE_QA_OUT debe ser una ruta privada de evidencia');
fs.mkdirSync(output,{recursive:true});
const shipping=[12.5,0,365.75];
const visibleLayer='.sv-load-status-layer:visible';
const near=(a,b,tolerance=4)=>Math.abs(a-b)<=tolerance;
async function nav(page,id){
 await page.evaluate(target=>window.showPage(target),id);
 await page.locator('#page-'+id+'.active').waitFor({state:'visible'});
}
async function capture(page,name,width){
 await page.screenshot({path:path.join(output,name+'-'+width+'.png'),animations:'disabled'});
}
for(const width of [390,1280])test('carteles, Compras y precios en '+width,{timeout:120000},async t=>{
 const local=await start(root,{count:4,currentPrices:true});
 const origin=new URL(local.url).origin;
 const roleConfig=Permissions.build({admin:{bloqueados:[],permitidos:['balancecompra','ordenes','actualizadorprecios','configuracion']}});
 const applyPaths={
  'sv_permisos/admin':roleConfig.admin,
  'sisventas/config/permisos/admin':roleConfig.admin,
  'sisventas/config/comprasParaguay/envioHabitual':{usd:shipping[0],fee:shipping[1],other:shipping[2]}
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
 apply(local.backend.state,applyPaths);
 for(const domain of Operational.domains){
  const fixtures=local.backend.state.sisventas?.[domain]||null;
  const rows=Object.fromEntries(Object.entries(fixtures||{}).map(([key,value])=>[key,Operational.summary(domain,value)]));
  rows._svCoverage={schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash:Financial.sourceDigest(fixtures)};
  applyPaths['sisventas/compras_resumen/'+domain]=rows;
 }
 apply(local.backend.state,applyPaths);
 let browser,page,release;
 const writeAttempts=[],pageErrors=[],failed=[],assetLoads=[];
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  page=await browser.newPage({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
  page.on('pageerror',error=>pageErrors.push(error.message));
  page.on('response',res=>{const u=new URL(res.url());if(u.origin===origin&&res.status()>=400)failed.push([u.pathname,res.status()]);if(u.origin===origin&&u.pathname==='/js/modules/purchase-orders.js')assetLoads.push(res.status());});
  await page.routeWebSocket('**/*',socket=>socket.close());
  const hold=new Promise(resolve=>{release=resolve;});
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(request.method()!=='GET'&&request.method()!=='HEAD'){
    writeAttempts.push({method:request.method(),path:url.pathname});
    return route.abort();
   }
   if(url.pathname==='/proyectos'&&url.searchParams.get('resumen')==='1'){
    await hold;
    return route.fulfill({json:{ok:true,projects:[],canCreate:true,next:''}});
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
  const check=async(name,work)=>t.test(name,async()=>{
   try{await work();}
   catch(error){
    await capture(page,'fallo-'+name,width).catch(()=>{});
    const context=await page.evaluate(()=>({active:document.querySelector('.page.active')?.id,
     purchaseAPI:typeof window.SisVentasCompras,loaderFailure:window.SVSessionAssets?.lastFailure,
     notes:window.__moduleAudit?.notes,refs:window.__moduleAudit?.reads?.slice(-15),
     pending:window.__moduleAuditSourceControl?.pending(),readiness:window.SVDataReadiness?.statusFor?.('balancecompra')}));
    console.error(JSON.stringify({name,width,assetLoads,failed,context}));
    throw error;
   }
  });
  await check('proyectos',async()=>{
  await nav(page,'proyectos');
  const loader=page.locator(visibleLayer).filter({hasText:'Cargando proyectos'});
  await loader.waitFor();
  assert.equal(await page.locator(visibleLayer).count(),1);
  const status=loader.getByRole('status');
  const rect=await status.boundingBox();
  assert.ok(rect&&near(rect.x+rect.width/2,width/2)&&near(rect.y+rect.height/2,page.viewportSize().height/2),'cartel centrado');
  assert.equal(await status.getAttribute('aria-live'),'polite');
  await capture(page,'proyectos-pendiente',width);
  release();
  await loader.waitFor({state:'hidden'});
  });

  await check('compras',async()=>{
  await page.evaluate(async()=>{
   const permissions=(await window.fbGet(window.fbRef(window.fbDB,'sisventas/config/permisos'))).val();
   window.aplicarPermisosRolesGuardados(permissions);
   if(!Number.isSafeInteger(window.PERMISOS_ROLES?.admin?.indiceRevision))throw Error('Falta la revisión del rol ficticio');
   const sdk={ref:window.fbRef,get:window.fbGet,onValue:window.fbOnValue,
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
  const cards=balance.locator('[data-exterior-draft-key]');
  const prepared=cards.filter({hasText:'Preparación ficticia exterior'});
  await prepared.waitFor();
  await prepared.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>__moduleAudit.reads.some(row=>
   row.path==='sv_purchase_exterior_drafts/qa_exterior_active/simulator'));
  await prepared.getByText('Preparación guardada · cargando detalle…',{exact:true}).waitFor({state:'hidden'});
  assert.equal(await cards.count(),1);
  assert.equal(await cards.filter({hasText:'Venta genérica ficticia'}).count(),0);
  const refs=await page.evaluate(()=>[...new Set(__moduleAudit.reads.map(row=>row.path))]
   .filter(ref=>ref.startsWith('sv_purchase_exterior_drafts/qa_exterior_')).sort());
  const activeBase='sv_purchase_exterior_drafts/qa_exterior_active/';
  const genericBase='sv_purchase_exterior_drafts/qa_exterior_generic/';
  assert.deepEqual(refs,[activeBase+'simulator',activeBase+'status',genericBase+'status'].sort());
  console.log(JSON.stringify({width,visibleCards:await cards.count(),
   statusCandidates:refs.filter(ref=>ref.endsWith('/status')).length,refs}));
  await capture(page,'compras-en-curso',width);
  const tabs=await Promise.all([active.boundingBox(),lists.boundingBox()]);
  assert.ok(tabs.every(box=>box&&box.x>=0&&box.x+box.width<=width+1),'pestañas en viewport');
  await lists.click();
  assert.equal(await lists.getAttribute('aria-selected'),'true');
  assert.equal(await active.getAttribute('aria-selected'),'false');
  await capture(page,'solicitudes-listas',width);
  });

  await check('envio',async()=>{
  await releaseSources();
  await nav(page,'configuracion');
  await page.locator('#page-configuracion').getByRole('button',{name:'Compras en Paraguay',exact:true}).click();
  const form=page.locator('#py-default-shipping');
  await form.waitFor();
  const fields=form.locator('[data-shipping-default]');
  await page.waitForFunction(()=>[...document.querySelectorAll('#py-default-shipping [data-shipping-default]')].map(x=>Number(x.value)).join(',')==='12.5,0,365.75');
  const layout=await fields.evaluateAll(inputs=>inputs.map(input=>{
   const label=input.closest('label')||document.querySelector('label[for="'+CSS.escape(input.id)+'"]');
   const range=document.createRange();
   const text=[...label.childNodes].find(node=>node.nodeType===3&&node.textContent.trim());
   const title=label.querySelector('span');
   if(text)range.selectNodeContents(text);
   const labelRect=title?.getBoundingClientRect()||(text?range.getBoundingClientRect():label.getBoundingClientRect());
   const r=input.getBoundingClientRect();
   return {x:r.x,y:r.y,w:r.width,h:r.height,labelBottom:labelRect.bottom};
  }));
  assert.equal(layout.length,3);
  assert.ok(layout.every(item=>item.labelBottom<=item.y+1&&item.x>=0&&item.x+item.w<=width+1),'etiquetas arriba y campos dentro del ancho');
  assert.ok(layout.every(item=>near(item.h,layout[0].h)&&near(item.w,layout[0].w)),'campos del mismo tamaño');
  if(width===1280)assert.ok(layout.every(item=>near(item.y,layout[0].y))&&new Set(layout.map(item=>item.x)).size===3);
  else assert.ok(layout.at(-1).y>layout[0].y,'el formulario debe refluir en celular');
  await form.scrollIntoViewIfNeeded();
  await capture(page,'envio-habitual',width);
  });

  await check('precios',async()=>{
  await releaseSources();
  await nav(page,'actualizadorprecios');
  await page.waitForFunction(()=>SVDataReadiness.statusFor('actualizadorprecios').ready);
  const prices=page.locator('#page-actualizadorprecios');
  const card=prices.locator('.card').filter({hasText:'Cambio masivo de precios de venta'}).filter({has:page.locator('#cfg-vm-alcance')});
  await card.waitFor();
  assert.equal(await page.locator('#cfg-vm-alcance').count(),1);
  assert.equal(await page.locator('#page-configuracion #cfg-vm-alcance').count(),0);
  const preceding=await card.evaluate(node=>Boolean(document.getElementById('mod-ap-iniciar').compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING));
  assert.equal(preceding,true);
  assert.equal(await prices.locator('#cfg-vm-aplicar').isDisabled(),true);
  await card.scrollIntoViewIfNeeded();
  assert.ok(await prices.evaluate(section=>section.scrollWidth<=section.clientWidth+2),'Actualizador sin desborde horizontal');
  await capture(page,'precio-masivo',width);
  });
  assert.equal(await page.evaluate(()=>window.__readOnlyPurchaseWriteAttempts),0);
  assert.deepEqual(writeAttempts,[],'el recorrido visual no intenta escrituras');
  assert.deepEqual(pageErrors,[]);
 }catch(error){
  if(page){await capture(page,'fallo',width).catch(()=>{});const context=await page.evaluate(()=>({active:document.querySelector(".page.active")?.id,access:window.SisVentas?.Access?.resolvePage("balancecompra"),notes:window.__moduleAudit?.notes,refs:window.__moduleAudit?.reads?.slice(-15),pending:window.__moduleAuditSourceControl?.pending(),readiness:window.SVDataReadiness?.statusFor?.("balancecompra")})).catch(()=>null);console.error(JSON.stringify({width,pageErrors,writeAttempts,failed,context,url:page.url()}));}
  throw error;
 }finally{
  release?.();
  try{await browser?.close();}finally{await new Promise(resolve=>local.server.close(resolve));}
 }
});
