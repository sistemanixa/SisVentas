'use strict';
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{createHash}=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const at=file=>require(path.join(root,'test/helpers',file));
const H=at('purchase-native-runtime.cjs'),Browser=at('purchase-native-browser.cjs');
const runtime=H.prerequisites();
const pdf=at('purchase-example-pdf.cjs');
test('PDF ficticio con lectura local PDF.js: SDK aplica una vez, recupera ACK y descarta análisis de otra sesión',
 {timeout:180000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
  a.match(fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8'),/Este comprobante ya fue aplicado/);
  const input=at('purchase-preparation-native-data.cjs')(false),provider=input.proveedores.provider;
  provider.pais='Argentina';
  input.productos.product.proveedores=[{proveedorKey:'provider',nombre:provider.nombre,precio:11,disponibilidad:'disponible'}];
  input.config={tipoCambio:{oficial:1000}};
  const f=await H.create({originals:input});let ui,releaseProjection;
  const projected=[];
  try{
   const joint=f.raw.require('./purchase-relations-projector').create({guard:f.backend.guard,store:f.backend.store,
    stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),
    actor:operationId=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+operationId,input:{operationId}})});
   const dispatcher=f.raw.require('./purchase-change-dispatcher').create({store:f.backend.store,joint,commercial:f.projector,enabled:true});
   let signalArrival,signalCompletion;
   const projectionArrived=new Promise(resolve=>{signalArrival=resolve;});
   const projectionCompleted=new Promise(resolve=>{signalCompletion=resolve;});
   const projectionGate=new Promise(resolve=>{releaseProjection=resolve;});
   const projector={async process(id){
    signalArrival(id);
    await projectionGate;
    const result=await dispatcher.process(id);
    projected.push({id,result});signalCompletion(id);
    return result;
   }};
   ui=await Browser.purchaseNativeBrowser({native:f.native,sourceRoot:root,preview:true,holdProject:false,issuer:f.issuer,projector,
    masters:{products:input.productos,providers:[{fbKey:'provider',...provider}],sales:[{fbKey:'sale',...input.ventas.sale}],exchangeRates:input.config.tipoCambio}});
   const page=ui.page,planner=page.locator('#py-planner'),listPath='sisventas/listas_materiales/list';
   for(const file of ['pdf.min.mjs','pdf.worker.min.mjs']){
    await page.route(new URL('/js/vendor/pdfjs/'+file,page.url()).href,route=>route.fulfill({
     contentType:'application/javascript',path:path.join(root,'js/vendor/pdfjs',file)
    }));
   }
   await page.evaluate(()=>{
    const previousFetch=window.fetch,update=fixtureSdk.update;
    window.SVServiceAuth={headers:async base=>base};
    window.fixtureImport={reads:0,hold:false,released:0,ackLost:0};
    window.fetch=async(url,opts)=>{
     if(!String(url).endsWith('/purchase-import'))return previousFetch(url,opts);
     throw Error('El PDF no admite análisis externo');
    };
    const read=File.prototype.arrayBuffer;
    File.prototype.arrayBuffer=async function(){
     if(this.type!=='application/pdf')return read.call(this);
     fixtureImport.reads++;
     if(fixtureImport.hold)await new Promise(resolve=>{fixtureImport.release=resolve;});
     const bytes=await read.call(this);
     fixtureImport.released++;
     return bytes;
    };
    fixtureSdk.update=async(ref,patch)=>{
     const result=await update(ref,patch);
     if(!fixtureImport.ackLost&&Object.keys(patch).some(key=>key.endsWith('/comprobantesCompra'))){
      fixtureImport.ackLost++;
      throw Error('Pérdida de ACK inyectada después de aplicar el SDK del emulador');
     }
     return result;
    };
   });
   await page.waitForFunction(()=>SisVentasCompras.state.loaded.listas_materiales&&SisVentasCompras.state.purchaseCommercialPending===false);
   await page.getByRole('button',{name:'Órdenes',exact:true}).click();
   await page.getByRole('button',{name:'Listas de materiales',exact:true}).click();
   await page.locator('#oc2-lists tr[onclick="ocAbrirListaMateriales(\'list\')"]:visible').click();
   const bytes=pdf(),sha=createHash('sha256').update(bytes).digest('hex');
   async function analyze(name){
    await planner.getByRole('button',{name:'Importar comprobante',exact:true}).click();
    await planner.locator('[data-pdf-file]').setInputFiles({name,mimeType:'application/pdf',buffer:bytes});
    await planner.locator('[data-pdf-analyze]').click();
   }
   async function apply(){
    await planner.locator('[data-pdf-check="0"]').check();
    await planner.locator('[data-pdf-apply]').click();
   }
   await analyze('cotizacion.pdf');await apply();
   const firstOperation=await Promise.race([projectionArrived,
    require('node:timers/promises').setTimeout(30000,null,{ref:false})]);
   a.ok(firstOperation,'El SDK debe emitir la operación antes de proyectar');
   const success=planner.getByText(/Precios revisados y comprobante guardados|Precios y comprobante guardados/);
   try{
    await page.waitForFunction(()=>fixtureImport.ackLost===1);
    a.equal(await f.native.get('sv_purchase_pending/'+firstOperation),true);
    a.equal(await success.count(),0,'No anunciar éxito mientras pendiente siga activo');
    a.equal(await page.evaluate(()=>SisVentasCompras.state.activeList.simuladorParaguay?.importHistory?.length||0),0);
    a.equal(await planner.locator('[data-pdf-apply]').isEnabled(),false);
   }finally{releaseProjection();}
   await page.waitForFunction(()=>fixtureImport.ackLost===1&&
    SisVentasCompras.state.activeList.simuladorParaguay?.importHistory?.length===1&&
    SisVentasCompras.state.purchaseCommercialPending===false);
   const saveNotice=planner.locator('.ep-foot > [role="status"]').filter({hasText:/Precios revisados y comprobante guardados/});
   try{
    await saveNotice.waitFor({state:'visible',timeout:30000});
   }catch(error){
    t.diagnostic(JSON.stringify({notices:await success.evaluateAll(elements=>elements.map(node=>({
     text:node.textContent,footer:!!node.closest('.ep-foot'),exportMenu:!!node.closest('.sv-purchase-menu, .ep-export-menu'),
     display:getComputedStyle(node).display,visibility:getComputedStyle(node).visibility,
     boxes:node.getClientRects().length
    })))}));
    throw error;
   }
   a.deepEqual(ui.commits,[firstOperation]);
   a.equal(await f.native.get('sv_purchase_pending/'+firstOperation),null);
   a.equal(await Promise.race([projectionCompleted,require('node:timers/promises').setTimeout(10000,null,{ref:false})]),firstOperation);
   a.equal(projected[0]?.id,firstOperation);
   a.equal(projected[0]?.result?.projected,true);
   const before=await f.native.get(listPath);
   a.equal(before.simuladorParaguay.importHistory[0].documentId,sha);
   a.deepEqual(Object.keys(before.comprobantesCompra),[sha]);
   a.equal(before.simuladorParaguay.rows[0].agreed,12);
   await analyze('misma-cotizacion.pdf');await apply();
   await planner.locator('[data-pdf-status]').filter({hasText:/ya fue aplicado/}).waitFor();
   a.equal(ui.commits.length,1);a.deepEqual(await f.native.get(listPath),before);
   await planner.locator('[data-import-close]').click();
   await page.evaluate(()=>{fixtureImport.hold=true;});
   await analyze('sesion-anterior.pdf');await page.waitForFunction(()=>typeof fixtureImport.release==='function');
   await page.evaluate(()=>{window._svOperacionesSesionEpoch=(window._svOperacionesSesionEpoch||0)+1;fixtureImport.release();});
   await page.waitForFunction(()=>fixtureImport.released===3&&!document.querySelector('[data-drop]')?.classList.contains('busy'));
   a.equal(await planner.locator('[data-pdf-apply]').count(),0);
   a.equal(ui.commits.length,1);a.deepEqual(await f.native.get(listPath),before);
   a.deepEqual(ui.errors,[]);
   // These exact viewer GETs are blocked by the harness. Record them separately
   // so they cannot be mistaken for an external HTTP(S) request.
   const chromeViewerGet=new Set([
    'GET chrome://resources/css/text_defaults_md.css',
    'GET chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.css',
    'GET chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/main.js',
    'GET chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/pdf_viewer_wrapper.js'
   ]);
   const viewer=ui.unexpectedHttp.filter(request=>chromeViewerGet.has(request));
   t.diagnostic(JSON.stringify({blockedChromeViewerRequests:viewer.length,resources:[...new Set(viewer)]}));
   a.deepEqual(ui.unexpectedHttp.filter(request=>!chromeViewerGet.has(request)),[]);
  }finally{releaseProjection?.();try{await ui?.close();}finally{t.diagnostic(JSON.stringify(await f.close()));}}
 });
