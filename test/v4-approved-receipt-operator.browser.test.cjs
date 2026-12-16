'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),{create}=require('./helpers/purchase-receipt-interleave.cjs'),{functionSource}=require('./helpers/app-functions.cjs');
const root=path.resolve(__dirname,'..'),output=process.env.SV_RECEIPT_OPERATOR_OUTPUT||path.join(root,'tmp/receipt-approved-operator');
function stage(promise){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No se alcanzó la escritura comercial de prueba')),10000);})]).finally(()=>clearTimeout(timer));}
const scripts=['js/core/commercial-money.v1.js','js/core/inventory-balance.v1.js','js/core/purchase-action-policy.v1.js','js/core/purchase-source-snapshot.v1.js','js/core/purchase-approved-wire.v1.js','js/core/purchase-approved-writes.js','js/core/purchase-commercial.js','js/core/operational-read-model.js','js/core/v4/session.js','js/modules/purchase-orders.js','js/core/v4/receipt-bootstrap.js'];
for(const rejected of [false,true])for(const width of [390,1280])test((rejected?'operator rejected receipt exposes Verificar guardado and restores the draft ':'operator approved receipt waits for real projection and saves once ')+width,{timeout:45000},async()=>{
 const f=await create({cleanStock:true}),before=f.get('sisventas'),watchers=new Map(),errors=[],outside=[];let browser,page;
 const allowed=new Set([...scripts,'css/app.css','css/surface-scroll.css']);
 const server=http.createServer((req,res)=>{const file=new URL(req.url,'http://fixture').pathname.slice(1);if(req.method!=='GET')return res.writeHead(405).end();if(!file){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="es" class="dark-mode"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/surface-scroll.css"><body class="dark-mode" style="height:auto;overflow:auto"><main class="content"><h1>Recepción de compra</h1><p>Datos ficticios · transporte en memoria</p><button class="btn" id="order-opener">Abrir OC-FIXTURE</button><section id="page-ordenes" class="page active"><div id="ordenes-content"></div></section><p id="operator-status" role="status"></p></main></body></html>');}if(!allowed.has(file))return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8');fs.createReadStream(path.join(root,file)).pipe(res);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(outside.push(r.request().url()),r.abort()));
  await page.exposeFunction('fixtureRead',async p=>(await f.sdk.get({path:p})).val());
  let deniedWrites=0;
  await page.exposeFunction('fixtureUpdate',async patch=>{
   if(rejected&&!Object.keys(patch).some(key=>key.startsWith('sv_purchase_requests/'))){
    deniedWrites++;
    return 'PERMISSION_DENIED';
   }
   await f.sdk.update({path:''},patch);
  });
  await page.exposeFunction('fixtureWatch',(p,id)=>{watchers.set(id,f.sdk.onValue({path:p},snapshot=>{void page.evaluate(({id,value})=>window.__receiptWatchers[id]?.({val:()=>value}),{id,value:snapshot.val()}).catch(()=>{});}));});
  await page.exposeFunction('fixtureUnwatch',id=>{watchers.get(id)?.();watchers.delete(id);});
  await page.goto(origin);await page.evaluate(roles=>{const app={options:{databaseURL:'https://purchase-fixture.invalid/'}};window.notes=[];window.__receiptWatchers={};let sequence=0;
   Object.assign(window,{isAuthenticated:true,fbApp:app,fbDB:{app},fbAuth:{app,currentUser:{uid:'u',getIdTokenResult:async()=>({claims:{svAccessVersion:1}})}},currentUserUid:'u',currentRole:'admin',currentUser:'Operador ficticio',PERMISOS_ROLES:roles,_svOperacionesSesionEpoch:1,proveedoresData:[{fbKey:'fixture',nombre:'Proveedor ficticio',activo:true}],prodData:{},ventasList:[],notify:message=>{notes.push(message);document.getElementById('operator-status').textContent=message;}});
   window.fixtureSdk={ref:(_db,p='')=>({path:p}),get:async ref=>({val:()=>ref.value}),update:async(_ref,patch)=>{
    const code=await fixtureUpdate(patch);
    if(code)throw Object.assign(Error('Fictional permission denied'),{code});
   },onValue(ref,callback){const id=String(++sequence);__receiptWatchers[id]=callback;void fixtureWatch(ref.path,id);return()=>{delete __receiptWatchers[id];void fixtureUnwatch(id);};}};
   fixtureSdk.get=async ref=>{const value=await fixtureRead(ref.path);return{val:()=>value};};window.fbRef=fixtureSdk.ref;window.fbGet=fixtureSdk.get;window.fbOnValue=fixtureSdk.onValue;
  },{admin:f.get('sv_permisos/admin')});
  await page.addScriptTag({content:functionSource('svCapturarContextoOperacion')});
  for(const file of scripts){if(file==='js/modules/purchase-orders.js')await page.evaluate(()=>{SVPurchaseCommercial.install(fixtureSdk);window.permisoModulo=module=>SVPurchaseActionPolicy.moduleAllowed(currentRole,PERMISOS_ROLES,module);window.svPuedeLeerDominio=domain=>SVPurchaseActionPolicy.moduleAllowed(currentRole,PERMISOS_ROLES,domain==='inventario_operativo'?'ordenes':domain);});await page.addScriptTag({url:origin+'/'+file});}
  const installed=await page.evaluate(()=>SVReceiptBootstrapV4.bind(window).enableLocalApproved());assert.equal(installed,true,await page.evaluate(()=>JSON.stringify({reason:SVReceiptBootstrapV4.bind(window).state(),guard:typeof svCapturarContextoOperacion})));
  await page.evaluate(()=>document.getElementById('order-opener').onclick=()=>ocAbrirOrden('o'));
  await page.locator('#order-opener').click();const modal=page.locator('#oc-order-modal');await modal.waitFor({state:'visible'});
  await modal.locator('.oc-item-provider').selectOption('fixture');await modal.locator('.oc-real-cost').click();await modal.locator('.oc-real-cost').fill('20');await modal.locator('.oc-receive-now').click();await modal.locator('.oc-receive-now').fill('1');
  assert.equal(await modal.locator('.oc-real-cost').inputValue(),'20');assert.equal(await modal.locator('.oc-receive-now').inputValue(),'1');await modal.getByRole('button',{name:'Registrar recepción',exact:true}).click();
  if(rejected){
   const body=modal.locator('#oc-order-modal-body'),verify=modal.locator('[data-commercial-pending]').getByRole('button',{name:'Verificar guardado',exact:true});
   await verify.waitFor({state:'visible'});
   await page.waitForFunction(()=>notes.some(n=>n.includes('Verificar recepción')));
   assert.equal(await body.isVisible(),false);
   assert.equal(await body.evaluate(el=>el.inert),true);
   assert.equal(await page.evaluate(()=>SVPurchaseCommercial.hasPending()),true);
   assert.equal(await verify.isEnabled(),true);
   assert.equal(await verify.evaluate(el=>{
    const b=el.getBoundingClientRect();
    return !el.closest('[inert],#oc-order-modal-body')&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
   }),true,'Verify must be reachable without scrolling hidden fields');
   assert.equal(deniedWrites,1);
   assert.deepEqual(f.get('sisventas'),before);
   fs.mkdirSync(output,{recursive:true});
   await page.screenshot({path:path.join(output,'denied-'+width+'.png')});
   await verify.click();
   await page.waitForFunction(()=>notes.some(n=>n.includes('No se realizó el guardado')));
   await body.waitFor({state:'visible'});
   assert.equal(await body.evaluate(el=>el.inert),false);
   assert.equal(await page.evaluate(()=>SVPurchaseCommercial.hasPending()),false);
   assert.equal(await verify.count(),0);
   assert.equal(await modal.locator('.oc-item-provider').inputValue(),'fixture');
   assert.equal(await modal.locator('.oc-real-cost').inputValue(),'20');
   assert.equal(await modal.locator('.oc-receive-now').inputValue(),'1');
   assert.equal(await modal.getByRole('button',{name:'Registrar recepción',exact:true}).isEnabled(),true);
   await modal.locator('.oc-real-cost').fill('21');
   assert.equal(await modal.locator('.oc-real-cost').inputValue(),'21');
   assert.equal(deniedWrites,1,'Verify and editing cannot resubmit');
   const requests=f.sdkWrites.flatMap(p=>Object.values(p)).filter(v=>v?.kind==='receipt'||v?.kind==='resolve');
   assert.deepEqual(requests.map(v=>v.kind),['receipt','resolve']);
   assert.notEqual(requests[1].operationId,requests[0].operationId);
   assert.equal(requests[1].input.targetOperationId,requests[0].operationId);
   assert.deepEqual(f.get('sisventas'),before);
   assert.equal(await page.evaluate(()=>notes.some(n=>n.startsWith('Recepción registrada'))),false);
   assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
   await page.screenshot({path:path.join(output,'rejected-editable-'+width+'.png')});
   return;
  }
  await stage(f.reached);
  assert.equal(f.sdkWrites.filter(p=>Object.hasOwn(p,'sv_purchase_receipts/'+f.operationId)).length,1);assert.equal(f.get('sisventas/inventario_operativo/P/general'),11);assert.equal(f.get('sisventas/ventas/s/costoTotal'),20);assert.equal(f.get('sv_commercial_pages_config/ready'),false);assert.equal(f.get('sv_client_accounts_config/ready'),false);assert.equal(await modal.isVisible(),true);assert.equal(await modal.locator('#oc-order-modal-body').isVisible(),false,'old commercial fields stay hidden while projection is pending');assert.match(await modal.locator('[data-commercial-pending]').textContent(),/Actualizando compra/);assert.equal(await page.evaluate(()=>notes.some(n=>n.startsWith('Recepción registrada'))),false);
  fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,'pending-'+width+'.png')});await f.project();await page.waitForFunction(()=>notes.some(n=>n.startsWith('Recepción registrada')));await modal.waitFor({state:'hidden'});
  assert.equal(f.get('sv_commercial_pages_config/ready'),true);assert.equal(f.get('sv_client_accounts_config/ready'),true);assert.equal(f.get('sv_purchase_pending/'+f.operationId),null);
  await page.locator('#order-opener').click();await modal.waitFor({state:'visible'});assert.equal(await page.evaluate(()=>SisVentasCompras.state.activeOrder.items[0].cantidadRecibida),1);assert.equal(await page.evaluate(()=>SisVentasCompras.state.activeOrder.items[0].ultimoCostoReal),20);
  const saved=f.get('sisventas');assert.deepEqual(saved.pagos,before.pagos);assert.deepEqual(saved.comisiones,before.comisiones);for(const key of ['total','subtotal','iva','fecha'])assert.deepEqual(saved.ventas.s[key],before.ventas.s[key]);assert.equal(saved.ventas.s.items[0].qty,before.ventas.s.items[0].qty);assert.equal(saved.ventas.s.items[0].punit,before.ventas.s.items[0].punit);assert.equal(f.sdkWrites.filter(p=>Object.hasOwn(p,'sv_purchase_receipts/'+f.operationId)).length,1);assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await page.screenshot({path:path.join(output,'confirmed-'+width+'.png')});
 }finally{if(page)await page.evaluate(()=>document.dispatchEvent(new Event('sisventas:session-ended'))).catch(()=>{});for(const stop of watchers.values())stop();watchers.clear();await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));await f.close();}
});
