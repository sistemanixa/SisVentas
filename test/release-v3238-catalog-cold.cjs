'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{createRequire}=require('node:module');
const root=process.env.SV_RELEASE_ROOT;
assert.ok(root);
const load=createRequire(path.join(root,'index.html'));
const {chromium}=load('playwright');
const {start}=load('./test/helpers/cold-sale-local.cjs');
const output=process.env.SV_RELEASE_QA_OUT||path.join(__dirname,'catalogo-cold-qa');
fs.mkdirSync(output,{recursive:true});
(async()=>{
 const local=await start(root,{count:2,currentPrices:true});
 let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  for(const [role,allowed,width] of [['admin',true,1280],['administrativo',true,390],['administrativo',false,1280]]){
   const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
   const messages=[], productRequests=[];
   page.on('pageerror',error=>messages.push(error.message));
   page.on('request',request=>{const u=new URL(request.url());const spec=JSON.parse(u.searchParams.get('spec')||'null');if(spec?.path==='sisventas/productos')productRequests.push(spec.path);});
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==new URL(local.url).origin)return route.abort();
    if(url.pathname!=='/fixture-start.js')return route.continue();
    const response=await route.fetch();
    const original=await response.text();
    let source=original.replace("currentRole='admin'","currentRole="+JSON.stringify(role))
      .replace('window.tienePermiso=()=>true;window.permisoModulo=()=>true;window.svPuedeLeerDominio=()=>true;','')
      .replace(/document\.body\.classList\.remove\('sv-sesion-cerrada'\);.*?app\.inert=false;/,'')
      .replace(/document\.dispatchEvent\(new Event\('sisventas:session-ready'\)\);setTimeout\(\(\)=>\{showPage\('detalle'\);svCargarDatosDePaginaActual\('detalle'\);\},250\);/,
        '__moduleAuditSourceControl.release("productos");__moduleAuditSourceControl.release("empleados");_completarLogin(currentUser);');
    assert.ok(source.includes('_completarLogin(currentUser)')&&!source.includes("app.inert=false"));
    source=fs.readFileSync(path.join(root,'js/modules/security-storage.js'),'utf8')+String.fromCharCode(10)+source;
    await route.fulfill({response,body:source});
   });
   const authz=load('./js/core/permission-index').build({
    admin:{bloqueados:[]},administrativo:{bloqueados:allowed?[]:['catalogo']}
   });
   local.backend.state.sv_permisos=authz;
   load('./test/helpers/labor-ui-flow.cjs').apply(local.backend.state,{'sisventas/config/permisos':authz});
   await page.goto(local.url+'#/catalogo');
   try{
    await page.waitForFunction(()=>document.getElementById('screen-app').classList.contains('visible'),{},{timeout:14000});
    await page.locator('#screen-login').waitFor({state:'hidden',timeout:12000});
    await page.locator('#screen-loading').waitFor({state:'hidden',timeout:12000});
    if(allowed){
     await page.locator('#page-catalogo.active #catalogo-grid').getByText('Producto 0',{exact:true}).first().waitFor({state:'visible',timeout:12000});
     assert.ok(productRequests.length,'Catálogo debe pedir su fuente de productos');
    }else{
     assert.equal(await page.locator('#page-catalogo').isVisible(),false);
     assert.equal(await page.evaluate(()=>permisoModulo('catalogo')),false);
    }
    await page.screenshot({path:path.join(output,role+'-'+width+'.png'),animations:'disabled'});
    console.log(JSON.stringify({role,allowed,width,productRequests:productRequests.length,messages}));
   }catch(error){
    const state=await page.evaluate(()=>({active:document.querySelector('.page.active')?.id,loading:document.getElementById('loading-msg')?.textContent,notes:window.__moduleAudit?.notes,role:currentRole,allowed:permisoModulo('catalogo')}));
    console.error(JSON.stringify({role,width,state,messages}));
    throw error;
   }finally{await page.close();}
  }
 }finally{
  await browser?.close();
  await new Promise(resolve=>local.server.close(resolve));
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
