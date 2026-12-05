'use strict';
const test=require('node:test'),a=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{createHash}=require('node:crypto');
const root=path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'));
const at=file=>require(path.join(root,'test/helpers',file));
const H=at('purchase-native-runtime.cjs'),Browser=at('purchase-native-browser.cjs');
const runtime=H.prerequisites();
function pdf(){
 const stream='BT /F1 12 Tf 20 100 Td (P1 - Precio unitario 12 ARS) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  '<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'\nendstream'];
 let body='%PDF-1.4\n',offsets=[];
 objects.forEach((value,i)=>{offsets.push(Buffer.byteLength(body));body+=(i+1)+' 0 obj\n'+value+'\nendobj\n';});
 const xref=Buffer.byteLength(body);
 return Buffer.from(body+'xref\n0 6\n0000000000 65535 f \n'+offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')+
  'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}
test('PDF ficticio con lectura simulada: SDK aplica una vez, recupera ACK y descarta análisis de otra sesión',
 {timeout:180000,skip:runtime.missing.length?runtime.missing.join('; '):false},async t=>{
  a.match(fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8'),/Este comprobante ya fue aplicado/);
  const input=at('purchase-preparation-native-data.cjs')(false),provider=input.proveedores.provider;
  provider.pais='Argentina';
  input.productos.product.proveedores=[{proveedorKey:'provider',nombre:provider.nombre,precio:11,disponibilidad:'disponible'}];
  input.config={tipoCambio:{oficial:1000}};
  const f=await H.create({originals:input});let ui;
  try{
   const joint=f.raw.require('./purchase-relations-projector').create({guard:f.backend.guard,store:f.backend.store,
    stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),
    actor:operationId=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',opId:'purchase_projection_'+operationId,input:{operationId}})});
   const dispatcher=f.raw.require('./purchase-change-dispatcher').create({store:f.backend.store,joint,commercial:f.projector,enabled:true});
   ui=await Browser.purchaseNativeBrowser({native:f.native,sourceRoot:root,preview:true,holdProject:false,issuer:f.issuer,projector:dispatcher,
    masters:{products:input.productos,providers:[{fbKey:'provider',...provider}],sales:[{fbKey:'sale',...input.ventas.sale}],exchangeRates:input.config.tipoCambio}});
   const page=ui.page,planner=page.locator('#py-planner'),listPath='sisventas/listas_materiales/list';
   await page.evaluate(()=>{
    const previousFetch=window.fetch,update=fixtureSdk.update;
    window.SVServiceAuth={headers:async base=>base};
    window.fixtureImport={reads:0,hold:false,released:0,ackLost:0};
    window.fetch=async(url,opts)=>{
     if(!String(url).endsWith('/purchase-import'))return previousFetch(url,opts);
     fixtureImport.reads++;
     const data=JSON.parse(opts.body),doc=data.messages[0].content[0];
     if(doc.source.media_type!=='application/pdf')throw Error('Se esperaba el PDF ficticio');
     if(fixtureImport.hold)await new Promise(resolve=>{fixtureImport.release=resolve;});
     fixtureImport.released++;
     return new Response(JSON.stringify({content:[{text:'{"items":[{"id":0,"unit":12,"currency":"ARS","qty":1}]}'}]}),{status:200});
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
    await planner.getByRole('button',{name:'Importar comprobante con IA',exact:true}).click();
    await planner.locator('[data-pdf-file]').setInputFiles({name,mimeType:'application/pdf',buffer:bytes});
    await planner.locator('[data-pdf-analyze]').click();
   }
   async function apply(){
    await planner.locator('[data-pdf-check="0"]').check();
    await planner.locator('[data-pdf-apply]').click();
   }
   await analyze('cotizacion.pdf');await apply();
   await page.waitForFunction(()=>fixtureImport.ackLost===1&&
    SisVentasCompras.state.activeList.simuladorParaguay?.importHistory?.length===1&&
    SisVentasCompras.state.purchaseCommercialPending===false);
   a.equal(ui.commits.length,1);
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
   a.deepEqual(ui.errors,[]);a.deepEqual(ui.unexpectedHttp,[]);
  }finally{try{await ui?.close();}finally{t.diagnostic(JSON.stringify(await f.close()));}}
 });
