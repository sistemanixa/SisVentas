'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{executablePath}=require('./helpers/chromium-executable.cjs');
const {start}=require('./fixtures/commercial-full-app.cjs');
for(const width of [390,1280])test('Caja y OT · retorno sin repetir ni descartar edición '+width,{timeout:60000},async t=>{
 const touch=width===390,local=await start({count:2,startPage:'detalle'});
 t.after(()=>{local.server.closeAllConnections();local.server.close();});
 const browser=await chromium.launch({headless:true,executablePath:executablePath(chromium),args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:touch?800:720},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 page.setDefaultTimeout(5500);
 const external=[],errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));
 const today=new Date().toLocaleDateString('sv-SE');
 const data=local.backend.state.sisventas;
 data.ordenes_trabajo=Object.fromEntries(Array.from({length:32},(_,i)=>['key'+i,{id:'OT-'+(200+i),cliente:'Laboratorio '+i,estado:'pendiente',fecha:today,dir:'Calle ficticia',tecnico:'Técnico',materiales:[]}]));
 data.caja={[today]:{admin:{apertura:70},admin_movs:Object.fromEntries(Array.from({length:30},(_,i)=>['m'+i,{tipo:'Ingreso',concepto:'Prueba '+i,monto:10,ts:i+1}]))}};
 const model=require('../js/core/record-list-model');
 local.backend.state.sv_record_list_config={schema:1,ready:true};
 data.listados_resumen={};
 for(const domain of model.domains){
  const rows=data[domain]||{},sourceHash=require('node:crypto').createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  data.listados_resumen[domain]={_svCoverage:{schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash},
   ...Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,model.summary(domain,v)]))};
 }
 const before=structuredClone(data);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==new URL(local.url).origin){external.push(u.hostname);return r.abort();}if(r.request().method()!=='GET')writes.push(u.pathname);return r.continue();});
 await page.route('**/fixture-bootstrap.js',async r=>{
  const response=await r.fetch(),body=await response.text();
  const hold="__moduleAuditSourceControl.hold(['productos','empleados']);";
  assert.equal(body.split(hold).length,2);
  await r.fulfill({response,body:body.replace(hold,'')+"\ndocument.addEventListener('sisventas:session-ready',()=>{window.SVRecordLists.install({sdk:{ref:fbRef,get:fbGet,onValue:fbOnValue,query:fbQuery}});window.__recordBound=true;},{once:true});"});
 });
 const act=async el=>touch?el.tap():el.click();
 async function menu(id){
  if(touch){
   const cdp=await page.context().newCDPSession(page);
   try{
    for(const x of [5,45,115,170,null]){
     await cdp.send('Input.dispatchTouchEvent',{type:x===5?'touchStart':x?'touchMove':'touchEnd',touchPoints:x?[{x,y:310}]:[]});
    }
   }finally{await cdp.detach();}
   await page.locator('.sidebar.open').waitFor();
  }else await page.locator('.sidebar').hover();
  await act(page.locator('.sidebar .nav-item[onclick*="\''+id+'\'"]:visible').first());
  await page.locator('#page-'+id+'.active').waitFor();
 }
 const position=()=>page.evaluate(()=>[document.scrollingElement.scrollTop,document.querySelector('.content').scrollTop]);
 async function back(id){if(touch)await act(page.locator('#sv-volver-global'));else await page.goBack();await page.locator('#page-'+id+'.active').waitFor();}
 async function restored(pos){await page.waitForFunction(([a,b])=>document.scrollingElement.scrollTop===a&&document.querySelector('.content').scrollTop===b,pos);}
 try{
  await page.goto(local.url);await page.locator('#ventas-tbody tr').nth(1).waitFor();assert.equal(await page.evaluate(()=>window.__recordBound),true);
  await page.evaluate(()=>{
   const log=window.traceReturn=[];
   document.addEventListener('sisventas:ot-closed',()=>{
    const snap=()=>[document.activeElement?.tagName,document.activeElement?.dataset.otReturnKey,scrollY,document.querySelector('.content').scrollTop];
    log.push(['closed',snap()]);requestAnimationFrame(()=>log.push(['after',snap()]));
   });
   for(const event of ['popstate','hashchange','pointerdown','click','sisventas:page-changed','scroll']){
    window.addEventListener(event,e=>{const item=[event,e.target?.id||e.target?.className?.baseVal||e.target?.tagName,scrollY,document.querySelector('.content')?.scrollTop];
     if(event!=='scroll'||item[2]!==log.at(-1)?.[2]||item[3]!==log.at(-1)?.[3])log.push(item);},true);
   }
  });
  await menu('caja');await act(page.locator('#page-caja button[onclick*="caja-mov-form"]'));
  await page.locator('#cm-concepto').fill('Borrador local');await page.locator('#cm-monto').fill('37');
  await page.locator('#caja-movimientos').getByText('Prueba 12',{exact:true}).scrollIntoViewIfNeeded();
  const cash=await position();t.diagnostic('cash '+JSON.stringify(cash));assert.ok(cash.some(n=>n>0));
  await menu('ordentrabajo');await back('caja');await restored(cash);
  assert.equal(await page.inputValue('#cm-concepto'),'Borrador local');assert.match(await page.inputValue('#cm-monto'),/37/);
  await menu('ordentrabajo');
  await page.locator('#ot-busq').fill('Laboratorio');
  const button=page.locator('[data-ot-return-key="key15"]');
  await button.scrollIntoViewIfNeeded();const list=await position();assert.ok(list.some(n=>n>0));
  await act(button);await page.locator('#ot-detalle-view').waitFor();
  const notes=page.locator('#ot-nota-nueva');
  async function noteTab(){
   if(!await notes.isVisible())await act(page.locator('#ot-wiz301-nav button[onclick*="fotos"]'));
   await notes.waitFor();
  }
  t.diagnostic('saved '+JSON.stringify(await page.evaluate(()=>[window._svOTListReturn?.id,window._svOTListReturn?.top,window._svOTListReturn?.scroll?.className])));
  await noteTab();await notes.fill('Borrador OT local');
  const exit=page.locator('#ot-detalle-view button[onclick="volverDesdeDetalleOT()"]');
  await act(exit);
  await restored(list);await page.waitForFunction(()=>document.activeElement?.dataset.otReturnKey==='key15');
  assert.equal(await page.inputValue('#ot-busq'),'Laboratorio');
  await menu('caja');await back('ordentrabajo');await restored(list);
  assert.equal(await page.inputValue('#ot-busq'),'Laboratorio');
  await act(button);await page.locator('#ot-detalle-view').waitFor();
  await noteTab();assert.equal(await notes.inputValue(),'Borrador OT local');
  await page.evaluate(()=>{window.currentUserUid='other';document.dispatchEvent(new CustomEvent('sisventas:session-changed'));});
  assert.equal(await notes.inputValue(),'');assert.equal(await page.inputValue('#cm-concepto'),'');
  assert.equal(await page.locator('#ot-detalle-view').isVisible(),false);
  assert.deepEqual(writes,[]);
  assert.deepEqual(local.backend.state.sisventas,before);assert.equal(local.backend.commits.length,0);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  t.diagnostic(JSON.stringify({width,cash,list,writes}));
 }catch(e){
  t.diagnostic('trace '+JSON.stringify(await page.evaluate(()=>({events:window.traceReturn?.slice(-20),page:location.hash,focus:document.activeElement?.id,y:scrollY,c:document.querySelector('.content')?.scrollTop,ot:window.otData?.length,buttons:document.querySelectorAll('[data-ot-return-key]').length,notes:window.__moduleAudit?.notes?.slice(-2),cash:document.getElementById('caja-movimientos')?.textContent.slice(0,42)}))));
  t.diagnostic('trace '+JSON.stringify({errors:errors.slice(0,3),external:external.slice(0,3),writes}));throw e;
 }
});