'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{createRequire}=require('node:module'),{chromium}=require('playwright');
const sourceRoot=path.resolve(process.env.SV_OT_LINK_SOURCE_ROOT||path.join(__dirname,'..')),at=createRequire(path.join(sourceRoot,'cotizador/index.js'));
async function setup(scenario){
 const claim=scenario==='claim';
 const fixture=await at('../test/fixtures/commercial-full-app.cjs').start({count:1}),state=fixture.backend.state,Model=at('../js/core/record-list-model'),Activation=at('../scripts/lib/record-list-activation.cjs');
 state.sisventas.ordenes_trabajo={};
 for(const [key,id]of [['ot208','OT-208'],['ot209','OT-209']]){
  if(scenario==='single'&&key==='ot209')continue;
  const original={id,origen:claim&&key==='ot209'?'reclamo':'venta',ventaFbKey:'fixture0',ventaKey:'fixture0',ventaId:'V-FIXTURE-0',clienteFbKey:'c',cliente:'Cliente ficticio',estado:'pendiente',fecha:'2026-12-02',materiales:[{cod:'P-0',qty:1,vendida:1,entregada:0,instalada:0,devuelta:0}],...(claim&&key==='ot209'?{reclamoKey:'claim'}:{})},p='sisventas/ordenes_trabajo/'+key;
  state.sisventas.ordenes_trabajo[key]=Model.plan(p,null,original,'fixture-'+key)[p];
 }
 Object.assign(state.sisventas.ventas.fixture0,{otId:scenario==='duplicate'?'ot209':'ot208',otNumero:scenario==='duplicate'?'OT-209':'OT-208',otGenerada:true});
 const prepared=await Activation.scan(async(p,options)=>{const value=fixture.backend.get(p);return options?.shallow&&value!==null?Object.fromEntries(Object.keys(value).map(k=>[k,true])):value;});
 state.sisventas.listados_resumen=prepared.indexes;state.sv_record_list_config={schema:1,ready:true};
 assert.equal(Object.keys(Model.parseIndex('ordenes_trabajo',state.sisventas.listados_resumen.ordenes_trabajo)).length,scenario==='single'?1:2);
 return fixture;
}
for(const width of [390,1280])test('full active sale detail keeps explicit OT and reports duplicate without writing '+width,{timeout:45000},async()=>{
 for(const scenario of ['duplicate','single','claim']){
  const fixture=await setup(scenario),before=structuredClone(fixture.backend.state.sisventas);let browser,page;
  try{
   browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8000);await page.addInitScript(()=>localStorage.setItem('nixa_dark','1'));
   await page.route('**/*',route=>route.request().url().startsWith(fixture.url)?route.continue():route.abort());
   const db={ref:p=>({get:async()=>({val:()=>fixture.backend.get(p)})})},ownership=at('../cotizador/commercial-ownership').createCommercialOwnership({db,auth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'FICTICIO-SIN-VALIDEZ');assert.equal(revoked,true);return{uid:'u'};}},enabled:true,readAsUser:(p,a)=>fixture.backend.store.readAsUser(p,a)});
   await page.route('**/comerciales/ventas/registro/*',async route=>{const request=route.request(),url=new URL(request.url());if(url.search)return route.continue();try{const actor=await ownership.authorize({method:request.method(),url:url.pathname,headers:request.headers()},'ventas'),key=decodeURIComponent(url.pathname.split('/').at(-1)),record=(await ownership.readAuthorizedRecordsByIds(actor,'ventas',[key]))[key];assert.ok(record);return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,record:{...record,fbKey:key}})});}catch(error){return route.fulfill({status:error.statusCode||503,contentType:'application/json',body:JSON.stringify({ok:false,mensaje:'Lectura ficticia rechazada'})});}});
   await page.goto(fixture.url);await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
   await page.evaluate(()=>{__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');});
   assert.equal(await page.evaluate(()=>{const names=Array.from(document.scripts).map(s=>s.src);return typeof SVSaleOTLink?.inspect==='function'&&names.findIndex(s=>s.includes('/js/core/sale-ot-link.js'))<names.findIndex(s=>/\/js\/app\.v/.test(s));}),true);
   await page.evaluate(()=>{showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');});await page.waitForFunction(expected=>window._otsDatosCargados&&otData.length===expected,scenario==='single'?1:2);
   await page.evaluate(()=>{showPage('detalle');svCargarDatosDePaginaActual('detalle');});await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);
   const writes=await page.evaluate(()=>__moduleAudit.writes.length);await page.locator('#ventas-tbody tr').first().click();
   const card=page.locator('#venta-detalle-seguimiento .metric').filter({has:page.locator('.m-label',{hasText:'OT asociada'})});await card.waitFor({state:'visible'});
   const expectedOT=scenario==='duplicate'?'OT-209':'OT-208',otBeforeScroll=await card.evaluate(node=>({value:node.querySelector('.m-value')?.textContent,sub:node.querySelector('.m-sub')?.textContent,rendered:node.closest('.metrics')?.checkVisibility?.({contentVisibilityAuto:true})??null}));
   assert.equal(otBeforeScroll.value,expectedOT,JSON.stringify(otBeforeScroll));if(scenario==='duplicate')assert.match(otBeforeScroll.sub??'',/Hay 2 OT para esta venta/,JSON.stringify(otBeforeScroll));else assert.equal(otBeforeScroll.sub,'Abrir orden de trabajo',JSON.stringify(otBeforeScroll));
   await card.scrollIntoViewIfNeeded();assert.equal(await card.isVisible(),true,JSON.stringify(otBeforeScroll));assert.equal(await card.locator('.m-value').innerText(),expectedOT,JSON.stringify(otBeforeScroll));
   if(scenario==='duplicate')assert.match(await card.locator('.m-sub').innerText(),/Hay 2 OT para esta venta/);else assert.equal(await card.locator('.m-sub').innerText(),'Abrir orden de trabajo');
   const output=path.join(__dirname,'../tmp/sale-ot-link-native');fs.mkdirSync(output,{recursive:true});await card.scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:path.join(output,scenario+'-'+width+'.png')});
   await card.click();await page.waitForFunction(expected=>document.querySelector('#ot-det-num')?.textContent===expected,scenario==='duplicate'?'OT-209':'OT-208');await page.locator('#page-ordentrabajo.active #ot-detalle-view').waitFor({state:'visible'});
   assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),writes);assert.equal(fixture.backend.commands.length,0);assert.equal(fixture.backend.commits.length,0);assert.deepEqual(fixture.backend.state.sisventas,before);
  }catch(error){if(page)console.error('Fictitious OT link diagnostics',await page.evaluate(()=>({errors:__moduleAudit.errors,notices:window.__fixtureNotifications,active:document.querySelector('.page.active')?.id,detailStyle:document.querySelector('#ot-detalle-view')?.getAttribute('style'),body:document.body.innerText.slice(-800)})));throw error;}finally{await browser?.close();await new Promise(resolve=>fixture.server.close(resolve));}
 }
});
for(const width of [390,1280])test('duplicate deletion confirmation opens with point reads only and Cancel never writes '+width,{timeout:25000},async()=>{
 const fixture=await setup('duplicate'),before=structuredClone(fixture.backend.state.sisventas),requests=[],capabilityReads=[],capabilityErrors=[];let browser,page;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6000);await page.addInitScript(()=>localStorage.setItem('nixa_dark','1'));
  page.on('request',request=>requests.push({method:request.method(),path:new URL(request.url()).pathname,body:request.postData()}));
  await page.route('**/*',route=>{const request=route.request();return request.url().startsWith(fixture.url)&&['GET','HEAD'].includes(request.method())?route.continue():route.abort();});
  // This fixture exposes only authenticated read-only v1 availability. No
  // prepare/delete command or v2 capability is supplied before confirmation.
  // Legacy fixture: only this exact read-only prepare path is absent.
  // Delete/relink and every other non-GET remain blocked by the global route.
  await page.route('**/operaciones/ot/eliminar/preparar',async route=>{
   try{const request=route.request(),url=new URL(request.url());
    assert.equal(url.origin,new URL(fixture.url).origin);assert.equal(url.pathname,'/operaciones/ot/eliminar/preparar');assert.equal(url.search,'');
    assert.equal(request.method(),'POST');assert.deepEqual(JSON.parse(request.postData()),{otKey:'ot209'});
    return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({ok:false,code:'SV_FIXTURE_ROUTE_MISSING'})});
   }catch(error){capabilityErrors.push(error.message);return route.abort();}
  });
  await page.route('**/laboral/capacidades',async route=>{
   try{
    const request=route.request(),url=new URL(request.url());
    assert.equal(url.origin,new URL(fixture.url).origin);assert.equal(url.pathname,'/laboral/capacidades');assert.equal(url.search,'');
    assert.equal(request.method(),'POST');assert.equal(request.postData(),'{}');assert.equal(request.headers()['content-type']?.split(';')[0],'application/json');
    const actor=await fixture.backend.gateway.authorize({method:request.method(),url:url.pathname,headers:request.headers()});
    assert.equal(actor.uid,'u');assert.equal(fixture.backend.state.sv_chat_roles[actor.uid]?.rol,'admin');
    capabilityReads.push({uid:actor.uid,body:request.postData()});
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,otDelete:{version:1,enabled:true}})});
   }catch(error){capabilityErrors.push(error.message);return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({ok:false,mensaje:'Capacidad ficticia rechazada'})});}
  });
  await page.goto(fixture.url);await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);await page.evaluate(()=>{__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');showPage('ordentrabajo');svCargarDatosDePaginaActual('ordentrabajo');});await page.waitForFunction(()=>window._otsDatosCargados&&otData.length===2);
  const row=page.locator('#ot-tbody tr').filter({hasText:'OT-209'});await row.waitFor({state:'visible'});await row.scrollIntoViewIfNeeded();
  const direct=row.locator('button[onclick^="eliminarOT("]'),trigger=row.getByRole('button',{name:'Más acciones',exact:true}),usesMenu=!await direct.isVisible(),opener=usesMenu?trigger:direct;
  async function openDelete(){if(usesMenu){await trigger.click();await row.locator('.sv-grid-actions-item').filter({hasText:'Eliminar'}).click();}else await direct.click();}
  await opener.scrollIntoViewIfNeeded();await opener.focus();const start=requests.length,capabilityStart=capabilityReads.length;function assertReadOnlyPreparation(attempts){assert.deepEqual(capabilityErrors,[]);assert.deepEqual(requests.slice(start).filter(row=>row.path.startsWith('/operaciones/ot/')),Array.from({length:attempts},()=>({method:'POST',path:'/operaciones/ot/eliminar/preparar',body:JSON.stringify({otKey:'ot209'})}))); assert.deepEqual(requests.slice(start).filter(row=>!['GET','HEAD'].includes(row.method)),Array.from({length:attempts},()=>[{method:'POST',path:'/operaciones/ot/eliminar/preparar',body:JSON.stringify({otKey:'ot209'})},{method:'POST',path:'/laboral/capacidades',body:'{}'}]).flat());assert.equal(capabilityReads.length-capabilityStart,attempts);}const baseline=await page.evaluate(()=>({writes:__moduleAudit.writes.length,reads:__moduleAudit.reads.length,scroll:document.querySelector('.content').scrollTop}));await openDelete();
  const dialog=page.locator('.sv-system-dialog-overlay');await dialog.waitFor({state:'visible'});assert.equal(await dialog.locator('.sv-system-dialog-titles strong').innerText(),'Eliminar OT-209');assert.equal(await dialog.getByRole('button',{name:'Eliminar OT-209',exact:true}).count(),1);assert.equal(await dialog.locator('.sv-system-dialog-message').innerText(),'¿Eliminar definitivamente OT-209 y conservar OT-208 vinculada a la venta? Esta acción no se puede deshacer.');
  const output=path.join(__dirname,'../tmp/sale-ot-link-native');fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,'confirmation-'+width+'.png')});
  assertReadOnlyPreparation(1);
  async function assertOTPointReads(attempts){const pointReads=await page.evaluate(start=>__moduleAudit.reads.slice(start).filter(r=>r.type==='get'&&/^sisventas\/ordenes_trabajo\/(ot208|ot209)$/.test(r.path)).map(r=>r.path).sort(),baseline.reads);assert.deepEqual(pointReads,Array.from({length:attempts},()=>['sisventas/ordenes_trabajo/ot208','sisventas/ordenes_trabajo/ot209']).flat().sort());}await assertOTPointReads(1);
  assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),baseline.writes);assert.equal(fixture.backend.commands.length,0);assert.equal(fixture.backend.commits.length,0);
  const cancel=dialog.getByRole('button',{name:'Cancelar',exact:true});await cancel.focus();await page.keyboard.press('Shift+Tab');assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true);await page.keyboard.press('Tab');assert.equal(await cancel.evaluate(el=>document.activeElement===el),true);await page.keyboard.press('Enter');await dialog.waitFor({state:'detached'});await page.waitForFunction(()=>window._svOTDeletePending?.size===0&&!document.body.classList.contains('sv-modal-stack-open'));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await opener.evaluate(el=>document.activeElement===el),true);assert.equal(await page.evaluate(()=>document.querySelector('.content').scrollTop),baseline.scroll);assertReadOnlyPreparation(1);assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),baseline.writes);assert.deepEqual(fixture.backend.state.sisventas,before);
  await openDelete();await dialog.waitFor({state:'visible'});assert.equal(await dialog.evaluate(el=>el.hasAttribute('data-sv-escape-owner')),true);await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});await page.waitForFunction(()=>window._svOTDeletePending?.size===0&&!document.body.classList.contains('sv-modal-stack-open'));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await opener.evaluate(el=>document.activeElement===el),true);assert.equal(await page.evaluate(()=>document.querySelector('.content').scrollTop),baseline.scroll);assertReadOnlyPreparation(2);await assertOTPointReads(2);assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),baseline.writes);assert.equal(fixture.backend.commands.length,0);assert.equal(fixture.backend.commits.length,0);assert.deepEqual(fixture.backend.state.sisventas,before);
 }catch(error){if(page)console.error('Fictitious confirmation diagnostics',await page.evaluate(()=>({errors:__moduleAudit.errors,active:document.querySelector('.page.active')?.id,focus:document.activeElement?.outerHTML.slice(0,300),rows:Array.from(document.querySelectorAll('#ot-tbody tr')).map(r=>({key:r.dataset.otRowKey,buttons:Array.from(r.querySelectorAll('button')).map(b=>({label:b.getAttribute('aria-label'),classes:b.className,rects:b.getClientRects().length,visibility:getComputedStyle(b).visibility,disabled:b.disabled,inert:!!b.closest('[inert]')}))})),ready:SVDataReadiness.statusFor('ordentrabajo')})));throw error;}finally{await browser?.close();await new Promise(resolve=>fixture.server.close(resolve));}
});
