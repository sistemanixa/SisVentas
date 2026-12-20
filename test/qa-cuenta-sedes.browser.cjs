'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),file=path.join(root,'scripts/dev-client-accounts.cjs');
const {createRequire}=require('node:module');
const {digest}=require('../cotizador/labor-guard');
async function fixture(){
 const code=fs.readFileSync(file,'utf8');
 const begin=code.indexOf(' const server=http.createServer('),end=code.indexOf(';await new Promise(resolve=>server.listen',begin);
 a.ok(begin>0&&end>begin);
 // Sólo construir la página de prueba y obtener su manejador. No crear socket.
 const pre=code.slice(0,begin).replace('window.svCapturarContextoOperacion=()=>()=>true;', 'window.svCapturarContextoOperacion='+require('./helpers/app-functions.cjs').functionSource('svCapturarContextoOperacion')+';').replace("http=require('node:http')","http={createServer:handler=>handler}")
 .replace('i<121','i<4').replace('if(consolidate)for', "sales.s1.clienteFbKey='c0';sales.s1.cliente=clients.c0.nombre;sales.s3.clienteFbKey='c1';sales.s3.cliente=clients.c1.nombre;clients.c1.clientePrincipalFbKey='c0';clients.c1.direccion='Sucursal';clients.c0.direccion='Central';if(consolidate)for")
 .replace('window.SVLaborWriteRecovery={assertAvailable(){},execute:async(_,send)=>send()};','')
 .replace('<script src="/fixture.js"></script>','<script src="/fixture.js"></script><script src="/recovery.js"></script>');
 a.doesNotMatch(pre,/\.listen\(|SVLaborWriteRecovery=|require\('node:http'\)/);
 const build=new Function('require','__dirname',pre+code.slice(begin,end)+';return {server,backend,files,measures};}return start;');
 return build(createRequire(file),path.dirname(file))({financial:true});
}
function gate(){let release;const promise=new Promise(r=>release=r);return {release,promise};}
test('F5 Cuenta dos ventas',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])for(const mode of ['tarde','recarga'])await t.test(width+' '+mode,async sub=>{
 const {backend,server,files}=await fixture(),initial=structuredClone(backend.get('sisventas/ventas/s2'));
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900}});
 const ack=gate(),committed=gate(),resolved=gate();
 sub.after(async()=>{ack.release();resolved.release();await ctx.close()});
 const errors=[],blocked=[],checks=[],sends=[];
 await ctx.routeWebSocket('**/*',socket=>socket.close());
 await ctx.route('**/*',async route=>{
  const r=route.request(),url=new URL(r.url()),p=url.pathname;
  if(url.origin!=='https://cuenta.invalid'){blocked.push(p);return route.abort();}
  if(p==='/recovery.js')return route.fulfill({path:path.join(root,'js/core/labor-write-recovery.js')});
  if(files.has(p.slice(1)))return route.fulfill({path:path.join(root,p.slice(1))});
  if(p==='/laboral/operacion'){
   const op=r.postDataJSON();checks.push(op);
   if(checks.length>1){await resolved.promise;}
   const receipt=backend.get('sv_labor_receipts/'+op.id);
   const confirmed=receipt?.actorUid==='u'&&receipt.digest===op.digest;
   return route.fulfill({json:{ok:true,status:checks.length===1||!confirmed?'pending':'confirmed'}});
  }
  if(!['/','/fixture.js','/read','/cuentas/extracto','/cuentas/preparar','/laboral/capacidades','/cobranzas/operacion'].includes(p)){
   if(p!=='/favicon.ico')blocked.push(p);return route.abort();
  }
  const req={method:r.method(),url:p+url.search,headers:r.headers(),async *[Symbol.asyncIterator](){yield r.postData()||''}};
  let status=200,body='',contentType;
  await server(req,{setHeader(k,v){contentType=v},writeHead(s,h){status=s;contentType=h?.['Content-Type'];return this},end(v){body=v||''}});
  if(status!==200)errors.push([p,status,body.slice(0,170)]);
  if(p==='/cobranzas/operacion'){
   sends.push(r.postDataJSON());committed.release();
   if(mode==='recarga')return route.abort();
   await ack.promise;
  }
  return route.fulfill({status,contentType,body});
 });
 const page=await ctx.newPage();page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 const rows=page.locator('#cc-tbody tr').filter({hasText:'Persona 0'});const source=rows.filter({hasText:'200,00'});
 const other=rows.filter({hasText:'100,00'});
 try{
 await page.goto('https://cuenta.invalid/');
 await source.click();
 const pick=async key=>{
 const fn=require('./helpers/app-functions.cjs').functionSource('seleccionarDomicilioHistorial');
 await page.evaluate(({fn,key})=>{
 window.clienteActualId='c0';window._histDomicilioRaiz='c0';
 window.verHistorialCliente=()=>{};
 (0,eval)('('+fn+')')(key);
 },{fn,key});
 a.equal(await page.evaluate(()=>_histDomicilioSeleccionado),key);
 };
 await pick('c0');
 await page.getByRole('button',{name:'Registrar pago de cuenta',exact:true}).click();
 await page.fill('#ccp-monto','110');await page.selectOption('#ccp-medio','Efectivo');
 await page.getByRole('button',{name:'Registrar e imputar',exact:true}).click();
 await Promise.race([committed.promise,page.waitForFunction(()=>document.querySelector('#fixture-message').textContent.length>0)]);
 a.equal(sends.length,1);
 a.equal(backend.get('sisventas/ventas/s0/totalPagado')+backend.get('sisventas/ventas/s1/totalPagado'),150);
 a.deepEqual([0,1].map(i=>backend.get('sisventas/ventas/s'+i+'/totalPagado')).sort((x,y)=>x-y),[50,100]);
 const post=digest(backend.state);
 const switchToOther=async()=>{
 const id=await other.getAttribute('data-account');
 await pick('c1');await page.evaluate(id=>verCuentaClienteReal(id),id);
 await page.waitForFunction(id=>_ccCuentaKeyActual===id,id);
 };
 if(mode==='tarde'){
  await switchToOther();

  ack.release();await page.waitForFunction(()=>!window._pagoCuentaGuardando);
  a.doesNotMatch(await page.locator('#fixture-message').innerText(),/Pago aplicado/);
 }else{
  const verify=page.locator('#sv-labor-write-recovery button');
  await verify.waitFor();await page.reload();await verify.waitFor();await source.evaluate(el=>el.click());await pick('c0');
  await verify.click();await page.waitForFunction(()=>SVLaborWriteRecovery.state()?.status==='unknown');
  await Promise.all([page.waitForRequest('**/laboral/operacion'),verify.click()]);
  await switchToOther();
  resolved.release();await verify.waitFor({state:'hidden'});
  a.equal(checks.length,2);a.deepEqual(checks[0],checks[1]);a.equal(checks[0].id,sends[0].id);
 }
 a.equal(await page.evaluate(()=>window._ccClienteKeyActual),'c0');
 a.equal(await page.evaluate(()=>window._histDomicilioSeleccionado),'c1');
 await page.evaluate(()=>volverListaCuentaCorriente());
 await source.filter({hasText:/150,00.*50,00/}).waitFor({state:'visible'});
 a.equal(sends.length,1);a.equal(digest(backend.state),post);a.deepEqual(backend.get('sisventas/ventas/s2'),initial);
 a.deepEqual(errors,[]);a.deepEqual(blocked,[]);
 }finally{sub.diagnostic(JSON.stringify({width,mode,errors,blocked,sends:sends.length,checks:checks.length,state:await page.evaluate(()=>[window._ccClienteKeyActual,window.SVLaborWriteRecovery?.state()?.status,document.querySelector('#fixture-message')?.textContent,document.querySelector('#cc-tbody')?.innerText.slice(0,120)])}));}
 });
});
