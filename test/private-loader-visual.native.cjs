'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {createRequire}=require('node:module');
const root=path.resolve(process.env.SV_RELEASE_ROOT||path.join(__dirname,'..'));
const load=createRequire(path.join(root,'index.html'));
const {chromium}=load('playwright');
const F=load('./test/helpers/private-finance-fixtures.cjs');
const out=process.env.SV_RELEASE_QA_OUT;
assert.ok(out,'SV_RELEASE_QA_OUT debe apuntar a una carpeta privada');
fs.mkdirSync(out,{recursive:true});
const assets=new Set(['personal-finance.html','css/private-finance.css','css/loading-status.css',
 'js/core/data-readiness.js','js/core/private-finance-model.js','js/core/private-finance-pdf.js',
 'js/core/private-finance-import-queue.js','js/modules/private-finance-ui.js']);
const state=JSON.stringify(F.seed()).replaceAll('<','\\u003c');
const fixture=`<!doctype html><html><body style="margin:0"><script>
window.calls={read:0,writes:0};
window.SVPrivateFinancePortal={
 identity:()=>({name:'Usuario ficticio'}),
 request(path){if(path){calls.writes++;throw Error('Escritura prohibida en fixture');}
  calls.read++;return new Promise((resolve,reject)=>{
   window.respond=kind=>kind==='error'?reject(Error('Error ficticio del puente')):resolve({state:${state}});
  });
 },close(){}
};
</script><iframe title="Gastos personales" src="/personal-finance.html" style="display:block;width:100%;height:100vh;border:0"></iframe></body></html>`;

test('Gastos personales usa un solo cartel común; resuelve, falla y cancela sin guardados',{timeout:120000},async()=>{
 const httpWrites=[];
 const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://fixture.invalid').pathname.slice(1);
  if(req.method!=='GET'){httpWrites.push([req.method,file]);res.writeHead(405).end();return;}
  if(!file){res.setHeader('Content-Type','text/html');res.end(fixture);return;}
  if(!assets.has(file)){res.writeHead(404).end();return;}
  const type=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
  res.setHeader('Content-Type',type);
  fs.createReadStream(path.join(root,file)).on('error',()=>res.destroy()).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  for(const width of [390,1280])for(const outcome of ['success','error','destroy']){
   const page=await browser.newPage({viewport:{width,height:width===390?844:900},serviceWorkers:'block'});
   page.setDefaultTimeout(6000);
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   const screenshot=name=>page.screenshot({path:path.join(out,'gastos-loader-'+width+'-'+outcome+'-'+name+'.png'),animations:'disabled'});
   try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.routeWebSocket('**/*',socket=>socket.close());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const frame=page.frameLocator('iframe');
    const layer=frame.locator('.sv-load-status-layer:visible');
    const status=layer.getByRole('status');
    await status.waitFor();
    await page.waitForFunction(()=>calls.read===1&&typeof respond==='function');
    assert.equal(await layer.count(),1);
    assert.equal(await frame.locator('.private-bootstrap-layer:visible').count(),0);
    assert.equal(await status.getAttribute('aria-live'),'polite');
    const style=await status.evaluate(card=>{
     const box=getComputedStyle(card),spinner=getComputedStyle(card.querySelector('strong'),'::before');
     return {background:box.backgroundColor,border:box.borderTopWidth,borderColor:box.borderTopColor,
      spinnerBorder:spinner.borderTopWidth,spinnerColor:spinner.borderTopColor,spinnerDisplay:spinner.display};
    });
    const painted=color=>color!=='transparent'&&!/^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(color);
    assert.ok(painted(style.background)&&parseFloat(style.border)>0&&painted(style.borderColor),JSON.stringify(style));
    assert.ok(style.spinnerDisplay!=='none'&&parseFloat(style.spinnerBorder)>0&&painted(style.spinnerColor),JSON.stringify(style));
    assert.match(await status.innerText(),/Cargando el espacio privado/);
    const bounds=await status.boundingBox(),viewport=page.viewportSize();
    assert.ok(bounds&&Math.abs(bounds.x+bounds.width/2-viewport.width/2)<=4);
    assert.ok(Math.abs(bounds.y+bounds.height/2-viewport.height/2)<=4);
    assert.equal(await frame.getByRole('heading',{name:'Resumen',exact:true}).isVisible(),false);
    await screenshot('pendiente');
    if(outcome==='destroy'){
     await frame.locator('html').evaluate(()=>window.SVPrivateFinanceUI.destroy());
     await status.waitFor({state:'detached'});
     const afterDestroy=await frame.locator('#app').innerHTML();
     await page.evaluate(()=>{respond('success');});
     // Yield through the response continuation and two browser renders.
     await frame.locator('html').evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
     assert.equal(await frame.locator('#app').innerHTML(),afterDestroy);
     assert.equal(await frame.getByRole('heading',{name:'Resumen',exact:true}).count(),0);
    }else{
     await page.evaluate(kind=>respond(kind),outcome);
     await frame.getByRole('heading',{name:outcome==='success'?'Resumen':'No se pudo abrir el espacio privado',exact:true}).waitFor();
     if(outcome==='error')await frame.getByText('Error ficticio del puente',{exact:true}).waitFor();
     else assert.match(await frame.locator('#app').innerText(),/TOTAL DE LIQUIDACIONES/);
    }
    await layer.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>calls),{read:1,writes:0});
    assert.deepEqual(errors,[]);
    if(outcome!=='destroy')await screenshot('resultado');
   }catch(error){
    await screenshot('fallo').catch(()=>{});
    throw error;
   }finally{await page.close();}
  }
  assert.deepEqual(httpWrites,[]);
 }finally{
  try{await browser?.close();}
  finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 }
});