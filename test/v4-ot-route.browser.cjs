'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{executablePath}=require('./helpers/chromium-executable.cjs');
const {start}=require('./fixtures/commercial-full-app.cjs');
for(const width of [390,1280])test('OT · entrega, reversión, devolución parcial y retorno '+width,{timeout:60000},async t=>{
 const touch=width===390,local=await start({count:2,startPage:'detalle'});
 t.after(()=>{local.server.closeAllConnections();local.server.close();});
 const browser=await chromium.launch({headless:true,executablePath:executablePath(chromium),args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width,height:touch?800:720},hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 page.setDefaultTimeout(5500);
 const external=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const data=local.backend.state.sisventas;
 const {purchase,connection}=require('./helpers/ot-approved-purchase.cjs');
 let {tree,otKey,uid}=await purchase(t,1,{technician:'Técnico de prueba'});
 const f=connection({readTree:()=>tree,writeTree:next=>{tree=next},otKey,uid,name:'Administrador ficticio'});
 const {get,ot:path}=f,sku='sisventas/inventario_operativo/p0',mirror='sisventas/compras_resumen/inventario_operativo/p0';
 data.ordenes_trabajo=structuredClone(tree.sisventas.ordenes_trabajo);
 const model=require('../js/core/record-list-model');
 local.backend.state.sv_record_list_config={schema:1,ready:true};
 data.listados_resumen={};
 for(const domain of model.domains){
  const rows=data[domain]||{},sourceHash=require('node:crypto').createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  data.listados_resumen[domain]={_svCoverage:{schema:1,ready:true,baselineCount:Object.keys(rows).length,sourceHash},
   ...Object.fromEntries(Object.entries(rows).map(([k,v])=>[k,model.summary(domain,v)]))};
 }
 const before=structuredClone(tree.sisventas);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==new URL(local.url).origin){external.push(u.hostname);return r.abort();}return r.continue();});
 await page.route('**/fixture-bootstrap.js',async r=>{
  const response=await r.fetch(),body=await response.text();
  const hold="__moduleAuditSourceControl.hold(['productos','empleados']);";
  assert.equal(body.split(hold).length,2);
  await r.fulfill({response,body:body.replace(hold,'')+"\ndocument.addEventListener('sisventas:session-ready',()=>{window.SVRecordLists.install({sdk:{ref:fbRef,get:fbGet,onValue:fbOnValue,query:fbQuery}});window.__recordBound=true;},{once:true});"});
 });
 await page.route('**/fixture-start.js',async r=>{
  const response=await r.fetch(),body=await response.text();
  const bypass="window.tienePermiso=()=>true;window.permisoModulo=()=>true;window.svPuedeLeerDominio=()=>true;";
  assert.equal(body.split(bypass).length,2);
  await r.fulfill({response,body:body.replace(bypass,'')});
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
 const calls=[];
 await page.exposeFunction('otTestRead',p=>get(p));
 await page.exposeFunction('otTestSend',async input=>{
  calls.push(input.kind);
  const ack=await f.joint(input);
  data.ordenes_trabajo=structuredClone(tree.sisventas.ordenes_trabajo);
  data.listados_resumen.ordenes_trabajo[otKey]=model.summary('ordenes_trabajo',get(path));
  if(calls.length===1||input.kind==='returnReceived')throw Error('Acuse perdido');
  return ack;
 });
 async function launch(){
  await page.goto(local.url);
  await page.locator('#ventas-tbody tr').nth(1).waitFor();
  const actor=await page.evaluate(()=>{
   SVOTLifecycle.installDirect({accessVersion:()=>null,readFresh:window.otTestRead,joint:window.otTestSend,isService:SVOTFirebaseRead.isService});
   return [currentUserUid,currentUser,currentRole,tienePermiso('ot.entregarMateriales'),tienePermiso('ot.rendirMateriales')];
  });
  assert.deepEqual(actor,['u','Administrador ficticio','admin',true,true]);
  await menu('ordentrabajo');
 }
 const btn=name=>page.getByRole('button',{name,exact:true});
 async function open(){
  await act(page.locator('[data-ot-return-key="'+otKey+'"]'));
  await page.locator('#ot-detalle-view').waitFor();
  if(!await page.locator('#ot-materiales').isVisible())await act(page.locator('#ot-wiz301-nav button[onclick*="materiales"]'));
  await page.locator('#ot-materiales').getByText('Producto 0',{exact:false}).first().waitFor();
 }
 async function twice(el){
  if(!touch)return el.dblclick();
  await el.scrollIntoViewIfNeeded();
  const b=await el.boundingBox();
  for(let i=0;i<2;i++)await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);
 }
 const balance=n=>{for(const p of [sku,mirror])assert.equal(get(p).general,n)};
 const receipt=page.locator('[data-delivery-receipt]');
 async function deliver(){
  await act(btn('Entregar'));
  await page.locator('dialog input').fill('2');
  await twice(btn('Confirmar entrega'));
  await receipt.waitFor();
  balance(0);
 }
 const exit=page.locator('#ot-detalle-view button[onclick="volverDesdeDetalleOT()"]');
 try{
  balance(1);
  await launch();await open();await deliver();
  assert.equal(get(path).remitosEntrega[f.writes[0]].ajustesStock[0].regularizado,1);
  assert.equal(calls.length,1);
  await act(exit);await open();
  await act(page.locator('[data-remito]'));
  await act(btn('Confirmar'));
  await btn('Entregar').waitFor();
  balance(1);
  assert.equal(get(path).audit.at(-1).reintegro,1);
  await deliver();
  await act(page.locator('#ot-btn-excepciones'));
  await page.locator('.ot-ex-return').fill('1');
  await twice(btn('Guardar rendición'));
  await page.locator('#ot-btn-recibir-devolucion').waitFor();
  balance(0);
  await act(page.locator('#ot-btn-recibir-devolucion'));
  await act(btn('Confirmar'));
  await page.locator('#ot-btn-recibir-devolucion').waitFor({state:'hidden'});
  await act(exit);await open();
  balance(1);
  for(const label of ['Instalado: 1','Devuelto: 1'])await page.locator('#ot-materiales').getByText(label,{exact:true}).waitFor();
  assert.equal(await page.locator('[data-remito]').count(),0);
  assert.equal(await receipt.count(),1);
  const line=get(path).materiales[0];
  assert.deepEqual([line.instalada,line.devuelta,line.costoUnitarioCompra],[1,1,21]);
  assert.deepEqual(calls,['delivery','delivery','delivery','custody','returnReceived']);
  assert.equal(f.writes.length,5);
  assert.equal(new Set(f.writes).size,5);
  assert.equal(get(sku).enCompra,1);
  t.diagnostic(JSON.stringify({width,calls,stock:get(sku).general,enCompra:get(sku).enCompra,installed:line.instalada,returned:line.devuelta,cost:line.costoUnitarioCompra}));
  for(const k of ['ventas','pagos'])assert.deepEqual(tree.sisventas[k],before[k]);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }catch(e){
  t.diagnostic(JSON.stringify({errors,calls,route:await page.evaluate(()=>[location.hash,document.querySelector('#notif')?.textContent,document.querySelector('#ot-materiales')?.innerText])}));
  throw e;
 }
});
