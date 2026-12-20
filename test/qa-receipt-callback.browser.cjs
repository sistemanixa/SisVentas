'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),{functionSource}=require('./helpers/app-functions.cjs');
const index=fs.readFileSync('index.html','utf8');
const code=[...(/function _cobroObservarContexto/.test(require('./helpers/active-app').readActiveApp().source)?['_cobroObservarContexto']:[]),'_cobroPrepararIntento','_cobroReiniciarIntento','_cobroLimpiarIntentosSesion','_cobroBotonGuardar','svCapturarContextoOperacion','verReciboDesdeHistorial','imprimirRecibo','_cobroAbrirRecibo'].map(functionSource).join('\n');
function setup(){
 Object.assign(window,{currentUserUid:'actorA',currentRole:'admin',fbAuth:{currentUser:{uid:'actorA'}},fbDB:{app:{options:{databaseURL:'https://local.invalid'}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,notes:[],notify:m=>notes.push(m),logoImpresionActualUrl:()=>'',escapeHTML:String,nombreClienteVigente:p=>p.cliente,formatoMedioPago:String,
 tienePermiso:()=>currentUserUid==='actorA'&&PERMISOS_ROLES.admin.indiceRevision===1,
 _svResolverVentaRegistro:()=>({fbKey:'saleA',id:'V-A',total:200}),
 _historialPagosActual:[{fbKey:'payA',venta:'V-A',ventaFbKey:'saleA',medio:'Efectivo',fecha:'2026-12-19',cliente:'Titular ficticio A',monto:75,saldoRestante:125}]});
 window.switchActor=id=>{
 currentUserUid='';currentRole='';document.dispatchEvent(new Event('sisventas:session-ended'));currentRole='admin';
 currentUserUid=id;fbAuth.currentUser={uid:id};_svOperacionesSesionEpoch++;
 document.dispatchEvent(new Event('sisventas:session-ready'));
 };
 document.dispatchEvent(new Event('sisventas:session-ready'));
}
test('Recibo y sesión',async t=>{
 const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const mode of ['aviso','Imprimir','Descargar','Compartir'])await t.test(mode,async sub=>{
 const ctx=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});sub.after(()=>ctx.close());
 const blocked=[];await ctx.route('**/*',r=>r.request().url()==='https://local.invalid/'?r.fulfill({contentType:'text/html',body:'<div class="content" id="page-cobranzas">'+index.match(/<button [^>]*onclick="registrarPago\(\)"[^>]*>.*?<\/button>/)[0]+'</div>'}):(blocked.push('red'),r.abort()));
 await ctx.exposeFunction('unexpected',()=>blocked.push('impresión'));
 await ctx.addInitScript(()=>{window.print=window.open=()=>window.unexpected()});
 const page=await ctx.newPage();page.setDefaultTimeout(2500);
 page.on('pageerror',e=>blocked.push(e.message));
 await page.goto('https://local.invalid/');
 await page.addScriptTag({path:'js/core/labor-write-recovery.js'});await page.addScriptTag({content:code});await page.evaluate(setup);

 await page.evaluate(()=>verReciboDesdeHistorial(0));
 const visor=page.locator('#cobro-recibo-visor'),frame=page.frameLocator('#cobro-recibo-visor iframe');
 await frame.getByText('Titular ficticio A',{exact:true}).first().waitFor();
 a.equal(await frame.locator('button:visible').count(),3);
 await page.evaluate(()=>{
  const w=document.querySelector('#cobro-recibo-visor iframe').contentWindow;
  window.effects=[];window.started=[];
  const hold=kind=>new Promise(r=>{started.push(kind);window.release=()=>r(new Blob(['demo']))});
  w.SVPrintLayout={ready:()=>hold('ready'),pdf:()=>hold('pdf')};
  w.html2pdf=()=>{};
  w.print=()=>effects.push('print');w.alert=()=>effects.push('alert');
  window._svDescargarBlobPresupuesto=()=>effects.push('download');
  w.HTMLAnchorElement.prototype.click=()=>effects.push('link');
  Object.defineProperties(w.navigator,{share:{value:()=>effects.push('share')},canShare:{value:()=>true}});
  for(const name of ['imprimirVistaRecibo','pdfRecibo']){
   const fn=w[name];w[name]=(...args)=>window.callback=fn.apply(w,args);
  }
 });
 page.on('download',()=>blocked.push('descarga'));
 if(mode==='aviso'){
  await page.evaluate(()=>{fbDB={app:{options:{databaseURL:'https://other.invalid'}}};document.dispatchEvent(new Event('sisventas:database-changed'))});
 }else{
  await frame.getByRole('button',{name:new RegExp(mode)}).click();
  a.deepEqual(await page.evaluate(()=>started),[mode==='Imprimir'?'ready':'pdf']);
  a.equal(await visor.isVisible(),true);
  // Sin aviso para aislar la verificación que sucede tras el await.
  await page.evaluate(async()=>{fbDB.app.options.databaseURL='https://different.invalid';release();await callback});
 }
 a.equal(await visor.count(),0);
 const result=await page.evaluate(()=>{
  imprimirRecibo();
  return {started,effects,old:!!window._ultimoPago||!!window._ultimoPagoVenta||!!window._ultimoPagoId,open:!!document.querySelector('#cobro-recibo-visor'),overflow:document.querySelector('.content').style.overflow};
 });
 sub.diagnostic(JSON.stringify(result));
 a.deepEqual(result.effects,[]);a.equal(result.old,false);a.equal(result.open,false);a.equal(result.overflow,'');a.deepEqual(blocked,[]);
 });
});
