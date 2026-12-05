
'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {functionSource}=require('./helpers/app-functions.cjs');

const functions=['_cobroBotonGuardar','registrarPago','_cobroAbrirRecibo','imprimirRecibo'];
const source=functions.map(name=>functionSource(name)).join('\n');
const fixtureScript=[
 "const currentUser='Persona ficticia';",
 "const sale={id:'V-FICTICIA',fbKey:'venta-ficticia',total:125,cliente:'Cliente ficticio',estadoPago:'pago_total',totalPagado:125};",
 "Object.assign(window,{fbDB:{},fbRef:()=>'',fbPush:()=>({key:'pago-ficticio'}),_svResolverVentaRegistro:()=>sale,_svTotalVentaCanonico:v=>v.total,_cobroNuevaClave:()=> 'grupo-ficticio',",
 "_cobranzaEstadoMonto:()=>({montoARS:125,montoOriginal:125,moneda:'ARS',tipoCambio:1,saldo:125,saldoTotal:true}),",
 "svCapturarContextoOperacion:()=>()=>true,_leerDocumentoGestion:async()=>null,_cobroPrepararIntento:(_,build)=>build(),",
 "notify:msg=>{document.getElementById('aviso').textContent=msg;},_svMensajeConfirmacionComisiones:msg=>msg,previewDocumentoCobro(){},iniciarMonedaCobranza(){},",
 "logoImpresionActualUrl:()=>''," ,
 "escapeHTML:v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\\x22/g,'&quot;'),",
 "nombreClienteVigente:p=>p.cliente,formatoMedioPago:String,",
 "registrarCobrosCanonicos:async({solicitudes})=>{window.fixtureSends=(window.fixtureSends||0)+1;await new Promise(resolve=>window.fixtureConfirm=resolve);return [{pago:solicitudes[0].pago,venta:sale}];}});"
].join('\n');
const html='<main class="content" style="height:100vh;overflow:auto"><section id="page-cobranzas"><input id="cob-venta" value="V-FICTICIA"><input id="cob-monto" value="125"><input id="cob-medio" value="Efectivo"><input id="cob-fecha" value="2026-12-05"><button onclick="registrarPago()">Registrar pago y emitir recibo</button><output id="aviso"></output></section></main>';

test('un único cobro ficticio presenta el recibo en el mismo navegador al recibir el acuse',async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:820}});
   page.setDefaultTimeout(5000);
   const external=[];
   await page.route('**/*',route=>{
     if(route.request().isNavigationRequest()&&route.request().url()==='http://127.0.0.1:8765/ficticio-recibo'){
       return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
     }
     external.push(route.request().resourceType());
     return route.abort();
   });
   await page.goto('http://127.0.0.1:8765/ficticio-recibo');
   await page.addScriptTag({content:fixtureScript+'\n'+source});
   const button=page.locator('#page-cobranzas button');
   const visor=page.locator('#cobro-recibo-visor[open]');
   await button.click();
   await page.waitForFunction(()=>typeof window.fixtureConfirm==='function');
   assert.equal(await button.isEnabled(),false);
   assert.match(await button.innerText(),/Registrando cobro/);
   assert.equal(await visor.count(),0);
   await page.evaluate(()=>fixtureConfirm());
   await visor.waitFor();
   const frame=visor.frameLocator('iframe');
   assert.match(await frame.locator('#recibo-pdf').innerText(),/V-FICTICIA/);
   assert.match(await frame.locator('#recibo-pdf').innerText(),/Venta saldada/);
   await page.waitForFunction(()=>document.querySelector('#cobro-recibo-visor')?.dataset.visorMs!==undefined);
   for(const name of ['preparacion','confirmacion','visor'])assert.ok(Number(await visor.getAttribute('data-'+name+'-ms'))>=0);
   assert.equal(await page.evaluate(()=>fixtureSends),1);
   assert.equal(browser.contexts().at(-1).pages().length,1);
   assert.deepEqual(external,[]);
   assert.equal(await page.locator('.content').evaluate(node=>node.style.overflow),'hidden');
   await visor.getByRole('button',{name:'Cerrar',exact:true}).click();
   await page.locator('#cobro-recibo-visor').waitFor({state:'detached'});
   assert.equal(await page.locator('.content').evaluate(node=>node.style.overflow),'auto');
   await page.close();
  }
 }finally{await browser.close();}
});

test('recorrido local con comando real de prueba: mide adjunto, guardado y recibo automático',async t=>{
 const {start}=require('../scripts/dev-collections-indexed.cjs');
 const local=await start();
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(10000);
  const external=[], errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('popup',()=>errors.push('Se abrió una ventana emergente'));
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin===local.url)return route.continue();
    external.push(route.request().resourceType());
    return route.abort();
  });
  await page.goto(local.url);
  await page.locator('#pagos-tbody tr').nth(49).waitFor();
  const adapters=[
    "const currentUser='Persona ficticia';",
    "window.fixtureNotices=[];const fixtureNotify=window.notify;",
    "window.notify=message=>{fixtureNotices.push(message);fixtureNotify(message);};",
    "Object.assign(window,{fbPush:()=>({key:'recibo-e2e-ficticio'}),_svResolverVentaRegistro:()=>window._svPagedCollectionSelected,_svTotalVentaCanonico:v=>v.total,_cobroNuevaClave:()=> 'grupo-recibo-e2e-ficticio',",
    "_cobranzaEstadoMonto:()=>({montoARS:Number(document.getElementById('cob-monto').value),montoOriginal:Number(document.getElementById('cob-monto').value),moneda:'ARS',tipoCambio:1,saldo:123.45}),",
    "svCapturarContextoOperacion:()=>()=>true,_cobroPrepararIntento:(_,build)=>build(),",
    "_svMensajeConfirmacionComisiones:msg=>msg,previewDocumentoCobro(){},logoImpresionActualUrl:()=>'',",
    "registrarCobrosCanonicos:async opciones=>{const ack=await fixtureCommand({id:'register-receipt-e2e',kind:'registrar',opciones});return ack.resultados;}});"
  ].join('\n');
  await page.addScriptTag({content:adapters+'\n'+source+'\n'+['_errorComprobanteArchivo','_leerDocumentoGestion','cobranzaMontoEditado','calcSaldoTrasCobranza'].map(name=>functionSource(name)).join('\n')});
  await page.locator('#cob-venta').fill('histórica');
  await page.locator('#cob-drop button').first().click();
  await page.waitForFunction(()=>document.getElementById('cob-venta').value==='V-ANTIGUA');
  await page.locator('#cob-monto').fill('123.45');
  const medio=page.locator('#cob-medio');
  await medio.evaluate(select=>select.add(new Option('Transferencia','Transferencia')));
  await medio.selectOption('Transferencia');
  const attachment=Buffer.from('%PDF-1.4\n% Comprobante ficticio\n%%EOF');
  await page.locator('#cob-documento').setInputFiles({name:'ficticio.pdf',mimeType:'application/pdf',buffer:attachment});
  await page.getByRole('button',{name:'Registrar pago y emitir recibo',exact:true}).click();
  const viewer=page.locator('#cobro-recibo-visor[open]');
  await page.waitForFunction(()=>fixtureNotices.length>0||!!document.querySelector('#cobro-recibo-visor[open]'));
  const earlyNotices=await page.evaluate(()=>fixtureNotices);
  assert.ok(await viewer.count(),JSON.stringify({earlyNotices,errors}));
  await viewer.waitFor();
  const receipt=viewer.frameLocator('iframe').locator('#recibo-pdf');
  assert.match(await receipt.innerText(),/V-ANTIGUA/);
  assert.match(await receipt.innerText(),/Venta saldada/);
  await page.waitForFunction(()=>!!document.getElementById('cob-registro').dataset.ultimoCobroTiempos);
  const timings=JSON.parse(await page.locator('#cob-registro').getAttribute('data-ultimo-cobro-tiempos'));
  assert.equal(Object.keys(timings).length,3);
  assert.ok(Object.values(timings).every(value=>Number.isInteger(value)&&value>=0));
  t.diagnostic('Comprobante ficticio y backend local: '+JSON.stringify(timings));
  assert.equal(local.backend.get('sisventas/pagos/recibo-e2e-ficticio/saldoRestante'),0);
  assert.equal(local.backend.get('sisventas/cobros_adjuntos/grupo-recibo-e2e-ficticio/data'),'data:application/pdf;base64,'+attachment.toString('base64'));
  assert.equal(local.backend.commits.length,1);
  assert.deepEqual(await page.evaluate(()=>fixtureNotices),['✓ Pago registrado correctamente']);
  await viewer.getByRole('button',{name:'Cerrar',exact:true}).click();
  await page.locator('#cobro-recibo-visor').waitFor({state:'detached'});
  assert.deepEqual(JSON.parse(await page.locator('#cob-registro').getAttribute('data-ultimo-cobro-tiempos')),timings);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
 }finally{
  await browser?.close();
  await new Promise(resolve=>{local.server.close(resolve);local.server.closeAllConnections();});
 }
});
