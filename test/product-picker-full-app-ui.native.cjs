'use strict';
// Full active HTML, genuine runtime/core/host and bounded fictitious HTTP. No real Firebase.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
const sourceRoot=path.resolve(process.env.SV_PICKER_SOURCE_ROOT||process.env.SV_PURCHASE_SOURCE_ROOT||path.resolve(__dirname,'..')),at=createRequire(path.join(sourceRoot,'cotizador/index.js')),{chromium}=at('playwright');
const active=at('../test/helpers/active-app.js').readActiveApp();assert(active.source.includes('function _svOpenProductRow('),'active app must contain reviewed migration');
const out=process.env.SV_PICKER_QA_OUT||path.join(require('node:os').tmpdir(),'sisventas-product-picker-ui');
async function start(){
 const local=await at('../test/fixtures/commercial-full-app.cjs').start({count:2,startPage:'detalle'}),requests=[],business=[],served=[];let currentAmount=139;
 const handlers=local.server.listeners('request');local.server.removeAllListeners('request');
 local.server.on('request',async(req,res)=>{
  const url=new URL(req.url,'http://fixture.invalid');
  if(url.pathname.startsWith('/fixture-picker-assets/')){const rel=url.pathname.slice('/fixture-picker-assets/'.length),allow=['js/core/product-picker.js','js/core/product-picker-remote.js','js/core/product-picker-bindings.js','js/core/product-picker-direct-facts.js','js/modules/product-picker-host.js','js/modules/product-picker-runtime.js'];if(req.method!=='GET'||!allow.includes(rel))return res.writeHead(404).end();served.push(rel);res.setHeader('Content-Type','text/javascript');return res.end(fs.readFileSync(path.join(sourceRoot,rel)));}
  if(url.pathname.startsWith('/productos/selector/')){
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>4096)return res.writeHead(413).end();}
   let input;try{input=JSON.parse(raw);}catch(_){return res.writeHead(400).end();}
   assert.equal(req.method,'POST');assert.match(req.headers.authorization||'',/^Bearer /);assert(['venta','presupuesto'].includes(input.consumer));assert.equal(input.context.currency,'ARS');assert(['create','edit'].includes(input.context.operation));
   requests.push({path:url.pathname,input});res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   if(url.pathname==='/productos/selector/buscar')return res.end(JSON.stringify({ok:true,items:[{productKey:'REMOTE',code:'P-REMOTE',name:'Producto remoto ficticio',unit:'Unidad',indicativeQuote:{amount:139,currency:'ARS',basis:'unit-sale'}}]}));
   if(url.pathname==='/productos/selector/verificar'){const n=requests.filter(r=>r.path===url.pathname&&r.input.context.documentId===input.context.documentId).length;return res.end(JSON.stringify({ok:true,selection:{productKey:'REMOTE'},code:'P-REMOTE',name:'Producto remoto ficticio',unit:'Unidad',quote:{amount:currentAmount,currency:'ARS',basis:'unit-sale'},checkedAt:100+n,incorporation:{itemType:'product',cost:{state:'known',unitARS:40,version:1,origin:'catalogo_verificado'}}}));}
   return res.writeHead(404).end();
  }
  if(req.method!=='GET'){business.push({method:req.method,path:url.pathname});return res.writeHead(405).end();}
  for(const handler of handlers)handler.call(local.server,req,res);
 });return{...local,requests,business,served,setAmount:value=>currentAmount=value};
}

let stoppedAfterFailure=false;
for(const width of (process.env.QA_CLASSIC_WIDTH?[Number(process.env.QA_CLASSIC_WIDTH)]:[390,1280]))test('classic selector genuine sale/budget '+width,{timeout:120000},async context=>{
 if(stoppedAfterFailure){context.skip('Stopped after first failure');return;}
 const local=await start(),browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 fs.mkdirSync(out,{recursive:true});const errors=[];
 try{
  const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===local.url?route.continue():route.abort());
  await page.goto(local.url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>currentUserUid==='u'&&document.querySelector('#page-detalle.active'));
  await page.evaluate(()=>{
   window.SVServiceAuth={headers:async initial=>({...initial,Authorization:'Bearer FICTICIO-SIN-VALIDEZ'})};
   const source=SVProductPickerRemote.create({baseUrl:location.origin,projectContext:SVProductPickerRuntime.projectContext,headers:SVServiceAuth.headers});
   window.SVProductSelector=SVProductPickerRuntime.create({root:window,baseUrl:location.origin,source});
   window.__qaRow=row=>{const copy=row.cloneNode(true);copy.querySelectorAll('[style]').forEach(node=>node.style.cssText=node.style.cssText);return{html:copy.innerHTML,data:{...row.dataset},inputs:Array.from(row.querySelectorAll('input')).map(input=>input.value)};};
  });
  for(const kind of ['venta','presupuesto']){
   local.setAmount(139);
   await page.evaluate(kind=>{window.__qaBeforeNavigationRow=document.querySelector('#det-body tr');__moduleAuditSourceControl.release('productos');__moduleAuditSourceControl.release('empleados');showPage(kind);svCargarDatosDePaginaActual(kind);},kind);
   try{await page.waitForFunction(kind=>SVDataReadiness.statusFor(kind).ready,kind);}catch(error){console.error('READINESS_CAUSAL',JSON.stringify(await page.evaluate(kind=>({kind,active:document.querySelector('.page.active')?.id,status:SVDataReadiness.statusFor(kind),pending:__moduleAuditSourceControl.pending(),errors:__moduleAudit.errors,notes:__moduleAudit.notes,reads:__moduleAudit.reads.slice(-20),role:currentRole,uid:currentUserUid,authUid:fbAuth?.currentUser?.uid,revision:PERMISOS_ROLES[currentRole]?.indiceRevision,domainProducts:svPuedeLeerDominio('productos'),domainEmployees:svPuedeLeerDominio('empleados'),modules:['venta','presupuesto','productos'].map(name=>[name,permisoModulo(name)]),started:window._fbCargaTodoActiva,productError:window._productosCargaError,employeeError:window._empleadosCargaError}),kind)));throw error;}
   if(kind==='venta')await page.waitForFunction(()=>{const row=document.querySelector('#det-body tr');return row&&row!==window.__qaBeforeNavigationRow&&window._ventaEditandoFbKey===null;});
   if(kind==='presupuesto'){await page.evaluate(()=>abrirNuevoPresupuesto());await page.locator('#ppto-form-view').waitFor();}
   await page.evaluate(kind=>{
    document.querySelectorAll('#qa-prior,#qa-target').forEach(row=>row.removeAttribute('id'));
    const image='data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMCIgaGVpZ2h0PSIyMCIvPg==';
    prodData={REMOTE:{fbKey:'REMOTE',codigo:'P-REMOTE',nombre:'Producto remoto ficticio',unidad:'Unidad',activo:true,ventaARS:139,pventa:139,compraARS:40,categoria:'QA-CAT',marca:'QA-MARCA',imagenUrl:image}};
    stockData={REMOTE:{cantidad:7}};window._ventaMonedaActual='ARS';window._pptoMonedaActual='ARS';
    const body=document.getElementById(kind==='presupuesto'?'pp-body':'det-body');body.replaceChildren();
    const prior=crearFilaProducto('OLD','Previo ficticio',77,2,0,{cod:'OLD',desc:'Previo ficticio',qty:2,costoUnitarioCompra:7,costoVersion:1}),target=crearFilaProducto('','',0,1,0);
    prior.id='qa-prior';target.id='qa-target';body.append(prior,target);initMoneyInputsEn(body);calcRow(prior.querySelector('.qty'));calcRow(target.querySelector('.qty'));if(kind==='presupuesto')calcPpTotales();window.__qaPrior=prior;
   },kind);
   await page.locator('#qa-prior [data-sv-actions-ready="1"]').waitFor({state:'attached'});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{window.__qaPriorBefore=__qaRow(__qaPrior);resolve();})));
   const opener=page.locator('#qa-target .prod-selector');
   async function openDropdown(){await opener.scrollIntoViewIfNeeded();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));if(!await page.evaluate(()=>document.querySelector('#prod-drop-global')?.style.display==='block'&&window._prodDropTR===document.querySelector('#qa-target')))await opener.click();}
   await openDropdown();
   const drop=page.locator('#prod-drop-global');await drop.waitFor({state:'visible'});assert.equal(await drop.getByRole('button',{name:'Escanear código del producto',exact:true}).count(),1);
   assert.equal(await page.getByRole('dialog',{name:'Buscar producto',exact:true}).count(),0);
   await page.locator('#prod-drop-inp').fill('P-REMOTE');const item=page.locator('#prod-drop-list .prod-drop-item[data-pid="REMOTE"]');await item.waitFor();
   assert.match(await item.innerText(),/139/);assert.match(await item.innerText(),/sobrante|comprar/);assert.equal(await item.locator('img').count(),1);
   await page.locator('#prod-drop-inp').fill('Producto remoto ficticio');await item.waitFor();
   await item.click();await page.waitForFunction(()=>document.querySelector('#qa-target').dataset.productoFbKey==='REMOTE');
   assert.equal(await page.locator('.sv-system-dialog-overlay').count(),0,'stable selection has no extra confirmation');
   assert.equal(await page.locator('#qa-target .price').inputValue(),'139');
   await page.waitForFunction(()=>window._prodDropTR&&window._prodDropTR!==document.querySelector('#qa-target')&&document.querySelector('#prod-drop-global')?.style.display==='block');
   const beforeEscape=await page.evaluate(()=>({page:document.querySelector('.page.active')?.id,route:location.hash,formVisible:!!document.querySelector('#qa-target')?.getClientRects().length}));
   await page.keyboard.press('Escape');await drop.waitFor({state:'hidden'});
   const afterEscape=await page.evaluate(()=>({page:document.querySelector('.page.active')?.id,route:location.hash,formVisible:!!document.querySelector('#qa-target')?.getClientRects().length}));
   assert.deepEqual(afterEscape,beforeEscape,'Escape closes only selector and preserves current form/route');
   await page.locator('#qa-target .btn-busq-avanz').click();const advanced=page.locator('#modal-busq-avanz');await advanced.waitFor();assert.equal(await advanced.getByRole('button',{name:'Escanear código del producto',exact:true}).count(),1);
   await page.locator('#ba-cat').selectOption('QA-CAT');await page.locator('#ba-marca').selectOption('QA-MARCA');await page.locator('#ba-texto').fill('no-match-QA');
   await page.getByRole('button',{name:/Limpiar/}).click();assert.equal(await page.locator('#ba-cat').inputValue(),'');assert.equal(await page.locator('#ba-marca').inputValue(),'');assert.equal(await page.locator('#ba-texto').inputValue(),'');
   await page.screenshot({path:path.join(out,'classic-advanced-'+kind+'-'+width+'.png')});
   await advanced.locator('button[onclick="cerrarBusquedaAvanzada()"]').click();await advanced.waitFor({state:'detached'});
   assert.equal(await page.locator('#qa-prior').evaluate(row=>row===__qaPrior),true);assert.deepEqual(await page.evaluate(()=>__qaRow(__qaPrior)),await page.evaluate(()=>__qaPriorBefore));
   local.setAmount(129);await openDropdown();await item.waitFor();await item.click();
   const review=page.locator('.sv-system-dialog-overlay');await review.waitFor();assert.match(await review.innerText(),/139/);assert.match(await review.innerText(),/129/);
   assert.equal(await page.locator('#qa-target .price').inputValue(),'139','changed price not applied before consent');
   await review.getByRole('button',{name:/Volver|Cancelar/}).click();assert.equal(await page.locator('#qa-target .price').inputValue(),'139');
   await openDropdown();await item.waitFor();await item.click();await review.waitFor();
   local.setAmount(128);
   await review.getByRole('button',{name:/Aceptar precio actual|Confirmar/}).click();
   await review.waitFor();await page.waitForFunction(()=>{const text=document.querySelector('.sv-system-dialog-overlay')?.textContent||'';return text.includes('129')&&text.includes('128');});
   assert.equal(await page.locator('#qa-target .price').inputValue(),'139','second remote change cannot apply before second consent');
   await page.screenshot({path:path.join(out,'classic-review-129-128-'+kind+'-'+width+'.png')});
   await review.getByRole('button',{name:/Aceptar precio actual|Confirmar/}).click();
   await page.waitForFunction(()=>getMontoRaw(document.querySelector('#qa-target .price'))===128);
   assert.equal(await page.locator('#qa-target').evaluate(row=>JSON.parse(row.dataset.itemComercial).costoUnitarioCompra),40);
   await page.evaluate(()=>_svCloseProductSelection());
   assert.equal(await page.locator('#qa-prior').evaluate(row=>row===__qaPrior),true);assert.deepEqual(await page.evaluate(()=>__qaRow(__qaPrior)),await page.evaluate(()=>__qaPriorBefore));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.screenshot({path:path.join(out,'classic-'+kind+'-'+width+'.png')});
  }
  assert.equal(local.backend.commits.length,0);assert.deepEqual(local.business,[]);assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0);assert.deepEqual(errors,[]);
 }catch(error){stoppedAfterFailure=true;const page=browser.contexts().flatMap(context=>context.pages())[0];if(page){await page.screenshot({path:path.join(out,'classic-causal-fail-'+width+'.png')}).catch(()=>{});console.error('CLASSIC_CAUSAL',JSON.stringify(await page.evaluate(()=>({active:document.querySelector('.page.active')?.id,targetConnected:!!document.querySelector('#qa-target'),priorConnected:window.__qaPrior?.isConnected,dropDisplay:document.querySelector('#prod-drop-global')?.style.display,dropRow:window._prodDropTR?.id,focus:document.activeElement?.id,scroll:document.querySelector('.content')?.scrollTop,notes:__moduleAudit.notes,errors:__moduleAudit.errors,started:window._fbCargaTodoActiva})).catch(()=>null)),JSON.stringify({business:local.business,requests:local.requests}));}throw error;}finally{await browser.close();local.server.closeAllConnections();await new Promise(resolve=>local.server.close(resolve));}
});
