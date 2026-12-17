'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const root=path.resolve(__dirname,'..'),artifacts=process.env.SV_QA_ARTIFACTS||path.join(root,'tmp/qa-oc-annul-ui');
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};}
for(const width of [390,1280])for(const ack of ['held','lost'])test('actual linked OC receipt and explicit annul via Joint/Session '+width+' '+ack,{timeout:45000},async()=>{
 const x=await fixture({received:false}),beforeSale=structuredClone(x.tree.sisventas.ventas.sale),receiptApplied=deferred(),receiptAck=deferred();
 const server=http.createServer((req,res)=>{if(req.method!=='GET'||req.url!=='/'){res.writeHead(404).end();return;}res.setHeader('Content-Type','text/html');res.end('<!doctype html><html class="dark-mode"><body class="dark-mode"><button id="origin">Orden ficticia</button></body></html>');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;let browser;
 try{
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url()===url+'/'?r.continue():r.abort());
  await page.exposeFunction('fixtureRead',x.read);await page.exposeFunction('fixtureReceipt',async body=>{const result=await x.sendReceipt(body);receiptApplied.resolve();await receiptAck.promise;return result;});await page.exposeFunction('fixtureCancellation',body=>x.ports.sendIntent(body));
  await page.goto(url,{waitUntil:'domcontentloaded'});await page.addStyleTag({content:fs.readFileSync(path.join(root,'css/app.css'),'utf8')+fs.readFileSync(path.join(root,'css/surface-scroll.css'),'utf8')+fs.readFileSync(path.join(root,'css/receipt-annul.v4.css'),'utf8')});
  await page.evaluate(permissions=>{
   window.notes=[];window.httpWrites=0;window.legacyWrites=0;
   const app={options:{databaseURL:'https://oc.fixture.invalid'}};
   Object.assign(window,{currentUserUid:'actor',currentUser:'Responsable ficticio',currentRole:'administrativo',PERMISOS_ROLES:permissions,_svOperacionesSesionEpoch:1,fbApp:app,fbDB:{app},fbAuth:{currentUser:{uid:'actor',getIdTokenResult:async()=>({claims:{svAccessVersion:8}})}},proveedoresData:[{fbKey:'provider',nombre:'Proveedor',activo:true}],prodData:{},ventasList:[],svConfirm:async()=>true,notify:n=>notes.push(n),fetch:()=>{httpWrites++;throw Error('No HTTP business transport admitted');}});
   const ref=(_db,p='')=>p,get=async p=>{const v=await fixtureRead(p);return{val:()=>v};};window.fbRef=ref;window.fbGet=get;
   window.fixtureSdk={ref,get,onValue:()=>()=>{},update:()=>{legacyWrites++;throw Error('No legacy writer admitted');}};
  },{administrativo:structuredClone(x.tree.sv_permisos.administrativo)});
  for(const file of ['js/core/commercial-money.v1.js','js/core/inventory-balance.v1.js','js/core/purchase-action-policy.v1.js','js/core/purchase-source-snapshot.v1.js','js/core/purchase-approved-wire.v1.js','js/core/purchase-approved-writes.js','js/core/purchase-commercial.js','js/core/operational-read-model.js','js/core/stock-clean-commit.v1.js','js/core/purchase-order-models.v1.js','js/core/purchase-order-receipt-adapter.v1.js','js/core/stock-model-digest.js','js/core/purchase-canonical-projections.v1.js','js/core/purchase-order-sale-projection.v1.js','js/core/purchase-order-receipt-session.v1.js','js/core/v4/receipt-joint.js','js/core/v4/receipt-annul-session.js'])await page.addScriptTag({content:fs.readFileSync(path.join(root,file),'utf8')});
  await page.evaluate(()=>SVPurchaseCommercial.install(fixtureSdk));await page.addScriptTag({content:fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8')});
  await page.evaluate(()=>{
   const user=fbAuth.currentUser,db=fbDB,current=()=>fbAuth.currentUser===user&&currentUserUid==='actor'&&fbDB===db;
   SisVentasCompras.installReceiptSession({...SVReceiptJointV4.client(fixtureReceipt).create({current,actor:{uid:'actor'},cutId:'fixture-cut'}),readFresh:fixtureRead,projectSale:SVPurchaseOrderSaleProjection.create(),operationId:()=> 'ui-receipt-1',now:()=>200});
   window.annulPort=SVReceiptAnnulSessionV4.create({databaseId:'demo_db',cutId:'fixture-cut',capture:()=>({uid:'actor'}),current,storage:sessionStorage,operationId:()=> 'ui-annul-1',now:()=>300,readFresh:fixtureRead,sendIntent:fixtureCancellation});SisVentasCompras.installCancellation(annulPort);
  });
  await page.locator('#origin').focus();await page.evaluate(()=>ocAbrirOrden('order'));const modal=page.locator('#oc-order-modal');await modal.waitFor({state:'visible'});await modal.locator('.oc-item-provider').selectOption('provider');await modal.locator('.oc-real-cost').fill('12');await modal.locator('.oc-receive-now').fill('2');await modal.locator('[onclick="ocRegistrarRecepcion()"]').click();await receiptApplied.promise;
  assert.equal(x.f.writes,1);assert.equal(x.tree.sisventas.inventario_operativo.product.general,12);assert.equal(x.tree.sisventas.ventas.sale.costoTotal,24);assert.equal(await modal.isVisible(),true);assert.equal(await page.evaluate(()=>notes.some(n=>n.startsWith('Recepción registrada'))),false);
  receiptAck.resolve();await page.waitForFunction(()=>notes.some(n=>n.startsWith('Recepción registrada')));assert.equal(await modal.isVisible(),false);assert.equal(await page.locator('#origin').evaluate(el=>el===document.activeElement),true);
  const received=structuredClone(x.tree.sisventas),history=structuredClone(received.ordenes.order.recepciones);
  for(const key of ['total','subtotal','pagos','comisionados','comisionTotal'])assert.deepEqual(received.ventas.sale[key],beforeSale[key],key);assert.equal(received.ventas.sale.items[0].punit,beforeSale.items[0].punit);assert.equal(received.ventas.sale.items[0].qty,beforeSale.items[0].qty);
  await page.evaluate(()=>ocAbrirOrden('order'));await modal.getByRole('button',{name:'Anular compra',exact:true}).click();const declaration=page.locator('#oc-annul-receipt-modal');await declaration.waitFor({state:'visible'});
  assert.equal(await declaration.locator('[data-annul-kind]').inputValue(),'');assert.equal(await declaration.locator('[data-annul-quantity]').inputValue(),'');for(const selector of ['[data-annul-receipt]','[data-annul-custody]','[data-annul-prior]'])assert.equal(await declaration.locator(selector).isChecked(),false);
  await declaration.locator('[data-annul-submit]').click();assert.equal(x.calls,0);assert.equal(x.f.writes,1);await declaration.locator('[data-annul-kind]').selectOption('incorrect-entry');await declaration.locator('[data-annul-reason]').fill('Ingreso incorrecto revisado expresamente por responsable ficticio');await declaration.locator('[data-annul-receipt]').check();await declaration.locator('[data-annul-quantity]').fill('2');await declaration.locator('[data-annul-custody]').check();await declaration.locator('[data-annul-prior]').check();
  assert.equal(await declaration.locator('[data-annul-verify]').isVisible(),false);
  assert.equal(await declaration.locator('[data-annul-status]').textContent(),'');
  assert.equal(await declaration.locator('.modal').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  fs.mkdirSync(artifacts,{recursive:true});await page.screenshot({path:path.join(artifacts,'declaration-'+width+'-'+ack+'.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(ack==='held')x.holdAck();else x.lostAck();await declaration.locator('[data-annul-submit]').click();
  if(ack==='held'){await x.written;assert.equal(await modal.isVisible(),true);assert.equal(await declaration.isVisible(),true);assert.equal(await page.evaluate(()=>notes.some(n=>n.startsWith('Anulación confirmada'))),false);assert.equal(x.cache.size,0,'Browser Session uses actual sessionStorage, not helper storage');x.releaseAck();await page.waitForFunction(()=>notes.some(n=>n.startsWith('Anulación confirmada')));}
  else{await declaration.locator('[data-annul-verify]').waitFor({state:'visible'});assert.equal(await declaration.locator('[data-annul-submit]').isDisabled(),true);assert.equal(x.calls,1);await page.evaluate(()=>{SisVentasCompras.uninstallCancellation(annulPort);annulPort=SVReceiptAnnulSessionV4.create({databaseId:'demo_db',cutId:'fixture-cut',capture:()=>({uid:'actor'}),current:()=>currentUserUid==='actor',storage:sessionStorage,operationId:()=> 'never-resend',now:()=>300,readFresh:fixtureRead,sendIntent:fixtureCancellation});SisVentasCompras.installCancellation(annulPort);return ocVerificarAnulacionRecepcion();});await page.waitForFunction(()=>notes.some(n=>n.startsWith('Anulación confirmada')));}
  assert.equal(x.calls,1);assert.equal(x.f.writes,2);assert.equal(x.tree.sisventas.inventario_operativo.product.general,10);assert.equal(x.tree.sisventas.ordenes.order.anulada,true);assert.deepEqual(x.tree.sisventas.ordenes.order.recepciones,history);assert.deepEqual(x.tree.sisventas.ordenes.order.items,received.ordenes.order.items);
  assert.equal(x.tree.sisventas.compras_resumen.inventario_operativo.product.general,10);
  assert.equal(x.tree.sisventas.ordenes.order.totalRealRecibido,24);
 const expected=structuredClone(received.ventas),v=expected.sale,line=v.items[0];
 assert.equal(v.costoTotal,24);
 for(const name of ['cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'])delete line[name];
 delete v.recepcionesAplicadas;
 Object.assign(line,{costoTotalCompra:14,costoUnitarioCompra:7});
 Object.assign(v,{costoTotal:14,margenPct:86,compraEstado:'preparacion',_svReadRevision:v._svReadRevision+1,
  _svReadOperation:'ui-annul-1',conciliacionCompraActualizadaEn:300});
 assert.deepEqual(x.tree.sisventas.ventas,expected);
  assert.deepEqual(x.tree.sisventas.pagos,received.pagos);
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('sv.oc.annul.v1:')||k.startsWith('sv.oc.receipt.pending.v1:')).length),0);assert.equal(await page.evaluate(()=>httpWrites),0);assert.equal(await page.evaluate(()=>legacyWrites),0);assert.equal(await modal.isVisible(),false);assert.deepEqual(errors,[]);
 }finally{receiptAck.resolve();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
});