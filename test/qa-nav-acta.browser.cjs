'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const skin=process.env.SV_QA_SKIN;
const overlay=file=>fs.readFileSync(path.resolve(skin,file),'utf8');
const html=read('index.html').replace(/<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,(tag,src)=>
 /^https?:/.test(src)||/\/(firebase|security-storage|user-access|service-auth|release-permissions|offline-core|private-finance-portal)\.js/.test(src)?'':tag)
 .replace(/<link\b[^>]*href=["']https?:[^>]*>/gi,'').replace('<head>','<head><script src="/mock.js"></script>').replace('</head>',skin?'<link rel="stylesheet" href="/sv-ui.css"></head>':'</head>').replace('</body>',skin?'<script src="/sv-ui.js"></script></body>':'</body>').replace('</body>','<script src="/start.js"></script></body>');
function seed(role){
 window.fbApp={options:{databaseURL:'https://agenda-db.invalid'}};
 fbDB.app=fbAuth.app=fbApp;
 fbAuth.currentUser.getIdTokenResult=async()=>({token:'fixture',claims:{}});
 fixtureRoot.sv_usuarios.fixture.rol=fixtureRoot.sv_chat_roles.fixture.rol=role;
 const d=new Date(),fecha=[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
 fixtureRoot.sisventas.agenda={uno:{descripcion:'Visita QA',fecha,hora:'09:00',tipo:'evento'}};
}
function start(role,origin,deny){
 document.addEventListener('DOMContentLoaded',()=>{
  const notify0=window.notify;
  __moduleAudit.notes=[];
  window.notify=function(text,...args){__moduleAudit.notes.push(String(text));return notify0.call(this,text,...args);};
  window.SISVENTAS_FUNCTIONS.cotizadorProveedor=location.origin;isAuthenticated=true;currentRole=role;currentUserUid='fixture';currentUser='Persona ficticia';currentUserEmail='fixture@example.invalid';
  const config=structuredClone(PERMISOS_DEFAULT);
  if(deny)config[role].acciones={agenda:{crear:false}};
  fixtureRoot.sv_permisos=SVPermissionIndex.build(config);
  aplicarPermisosRolesGuardados(fixtureRoot.sv_permisos);
  document.body.classList.remove('sv-sesion-cerrada');
  for(const id of ['screen-login','screen-loading'])document.getElementById(id).style.display='none';
  const app=document.getElementById('screen-app');
  app.style.display='flex';app.classList.add('visible');app.inert=false;
  const row={id:'OT-QA-513',cliente:'Cliente ficticio',clienteFbKey:'c',dir:'Norte QA 501',tecnico:'Equipo QA',fecha:svFechaLocalISO(),estado:'completada',obs:'Trabajo sintético norte',observacionesCierre:'Cierre sin observaciones',materiales:[],_svReadRevision:1};
  fixtureRoot.sisventas.ordenes_trabajo={otNorte:row};
  window.otBaseline=JSON.stringify(row);
  const customers={c:{id:'501',nombre:'Cliente ficticio',dir:'Norte QA 501',activo:true},b:{id:'502',nombre:'Cliente ficticio',dir:'Sur QA 502',activo:true}};
  fixtureRoot.sisventas.clientes=customers;
  const base={fecha:svFechaLocalISO(),vence:'2099-01-01',estado:'borrador',responsableUid:'fixture',responsableRevision:1,
   cliente:'Cliente ficticio',descuentoGeneral:0,conIva:false,total:800,subtotal:800,
   items:[{cod:'DEMO-1',productoFbKey:'p',desc:'Producto ficticio',qty:4,punit:200,sub:800,costoUnitarioCompra:100,costoTotalCompra:400,costoVersion:1}]};
  fixtureRoot.sisventas.presupuestos={
   manualQA:{...base,id:'PP-QA-817',tituloSolucion:'Proyecto norte',clienteFbKey:'c',domicilioFbKey:'c',direccion:customers.c.dir},
   manualSur:{...base,id:'PP-QA-818',tituloSolucion:'Proyecto sur',clienteFbKey:'b',domicilioFbKey:'b',direccion:customers.b.dir}
  };
  window.beforeDocs=JSON.stringify(fixtureRoot.sisventas.presupuestos);
  if(origin==='acta')window.SVOTChecklist.install({get:fbGet,ref:fbRef,serverTimestamp:fbServerTimestamp,onValue:fbOnValue,update(){throw Error('No se permiten escrituras de checklist');}});
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>{window._svInicioTrasRecarga?.();_svAbrirRutaActual();svCargarDatosDePaginaActual(_svPaginaDesdeRuta());});
 });
}
function intercept(){
 if(window===window.top)window.printAttempts=[];
 function qaPrint(){
  if(window===window.top||window.frameElement!==parent.document.querySelector('#ot-acta-vista-previa iframe'))throw Error('Impresión no autorizada');
  parent.printAttempts.push(document.title);
  if(parent.printAttempts.length===1)throw Error('Bloqueo sintético QA');
 }

 Object.defineProperty(window,'print',{configurable:false,writable:false,value:qaPrint});
 window.addEventListener('beforeprint',()=>{throw Error('No se admite impresión nativa');});
}
test('Navegación PP y acta OT',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])for(const dest of ['volver','revocar','acta']){
  await t.test(width+' '+dest,async sub=>{
  const role='admin',origin=dest,deny=false;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900}});
  sub.after(()=>ctx.close());
  const errors=[],blocked=[];
  const files={'/':html,'/mock.js':read('test/fixtures/module-audit-bootstrap.js')+'\n;('+seed+')('+JSON.stringify(role)+');','/start.js':'('+start+')(...'+JSON.stringify([role,origin,deny])+');'};
  if(skin){
   files['/sv-ui.js']=overlay('favorites.js')+';'+overlay('sv-ui.js');
   files['/sv-ui.css']=overlay('sv-ui.css')+'\n'+overlay('inbox.css');
  }
  await ctx.addInitScript(intercept);
  let release,requests=0;
  const gate=new Promise(resolve=>{release=resolve;});
  sub.after(release);
  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!=='https://agenda.invalid'||req.method()!=='GET'){blocked.push(req.resourceType());return route.abort();}
   if(p==='/comerciales/presupuestos/registro/manualQA'){
    requests++;
    await gate;
    return route.fulfill({json:{ok:true,record:{...JSON.parse(files.saved).manualQA,fbKey:'manualQA',tituloSolucion:'Título tardío QA'}}});
   }
   if(Object.hasOwn(files,p))return route.fulfill({body:files[p],contentType:p.endsWith('.css')?'text/css':p==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8'});
   const file=path.join(root,p);
   if(/^\/(js|css)\/[\w./-]+$|^\/(manifest.webmanifest|nixa-icon-192.png)$/.test(p)&&fs.existsSync(file))return route.fulfill({path:file});
   if(req.resourceType()==='script')errors.push(p);
   return route.fulfill({status:404,body:''});
  });
  const page=await ctx.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.stack.slice(0,320)));
  page.on('console',m=>{if(/import|module script/i.test(m.text()))errors.push(m.text().slice(0,160));});
  try{
   if(dest==='acta'){
    await page.goto('https://agenda.invalid/#/ordentrabajo');
    await acta(page,sub);
   }else{
   await page.goto('https://agenda.invalid/#/presupuesto');
   const eye=page.locator('[data-budget-view="manualQA"]:visible').first();
   await eye.waitFor();
   files.saved=await page.evaluate(()=>beforeDocs);

    const search=page.locator('#ppto-buscar');
    await search.fill('QA-817');
    await eye.locator('xpath=ancestor::tr[1]').getByText('PP-QA-817',{exact:false}).first().click();
    const detail=page.locator('#ppto-detalle-view');
    const edit=detail.getByRole('button',{name:/Editar/}).first();
    await edit.click();
    const form=page.locator('#ppto-form-view');
    const title=page.locator('#pp-titulo-solucion');
    await title.waitFor();
    assert.equal(await title.inputValue(),'Proyecto norte');
    assert.match(await page.locator('#pp-domicilio-seleccion').innerText(),/Norte QA 501/);
    await title.fill('Título sin confirmar');
    await form.locator('[onclick="volverListaPpto()"]').click();
    await page.getByRole('button',{name:'Volver sin guardar',exact:true}).click();
    await detail.waitFor();
    assert.equal(await page.locator('#ppto-det-numero').innerText(),'PP-QA-817');
    const reading=page.waitForRequest(r=>new URL(r.url()).pathname==='/comerciales/presupuestos/registro/manualQA');
    await detail.getByRole('button',{name:/Vista previa.*imprimir/i}).first().click();
    await reading;
    const preview=page.locator('#ppto-document-preview');
    await preview.waitFor();
    await page.evaluate(()=>{window.qaJob=_svPptoVistaActual.pending;});
    if(dest==='volver'){
     await preview.locator('[data-ppv-close]').click();
     await detail.locator('[onclick="volverListaPpto()"]').click();
     await eye.waitFor();
     assert.equal(await search.inputValue(),'QA-817');
     assert.equal(await page.locator('[data-budget-view="manualSur"]:visible').count(),0);
    }else{
     await page.evaluate(()=>{
      const cfg=structuredClone(PERMISOS_DEFAULT);
      cfg.admin.bloqueados=[...(cfg.admin.bloqueados||[]),'presupuesto'];
      const next=SVPermissionIndex.build(cfg);
      next.admin.indiceRevision=PERMISOS_ROLES.admin.indiceRevision+1;
      aplicarPermisosRolesGuardados(next);
      document.dispatchEvent(new Event('sisventas:permissions-changed'));
     });
     assert.equal(await page.evaluate(()=>permisoModulo('presupuesto')),false);
    }
    await preview.waitFor({state:'detached'});
    release();
    await page.evaluate(()=>qaJob);
    assert.equal(requests,1);
    sub.diagnostic(JSON.stringify({dest,width,requests,viewerClosed:await preview.count()===0,allowed:await page.evaluate(()=>permisoModulo('presupuesto'))}));
    assert.equal(await preview.count(),0);
    assert.doesNotMatch(await page.locator('body').innerText(),/Título tardío QA|Título sin confirmar/);
    assert.equal(await page.evaluate(()=>JSON.stringify(fixtureRoot.sisventas.presupuestos)),files.saved);
    if(dest==='volver'){
     await eye.locator('xpath=ancestor::tr[1]').getByText('PP-QA-817',{exact:false}).first().click();
     await edit.click();
     assert.equal(await title.inputValue(),'Proyecto norte');
     assert.match(await page.locator('#pp-domicilio-seleccion').innerText(),/Norte QA 501/);
    }
   }
   assert.ok(await page.evaluate(()=>__moduleAudit.writes.every(w=>w.path.startsWith('sv_borradores/fixture/'))));
   assert.deepEqual(blocked,[]);
   assert.deepEqual(errors,[]);
  }finally{
   release();
   sub.diagnostic(JSON.stringify({errors,blocked,requests,state:await page.evaluate(()=>({notes:__moduleAudit.notes,hash:location.hash,writes:__moduleAudit.writes.map(x=>x.path),active:document.querySelector('.page.active')?.id})).catch(()=>null)}));
  }
 });
 }
});
async function acta(page,sub){
 await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
 await page.locator('#ot-filtro-estado').selectOption({label:'Todos los estados'});
 await page.locator('#ot-tbody tr').filter({hasText:'OT-QA-513'}).locator('button[onclick*=abrirOTConCarga]').click();
 await page.getByRole('button',{name:/Finalizar/}).first().click();
 const trigger=page.locator('#ot-detalle-view button[onclick="imprimirActaOT()"]');
 await trigger.click();
 const modal=page.locator('#ot-acta-vista-previa');
 await modal.waitFor();
 const frame=modal.frameLocator('iframe');
 const text=await frame.locator('body').innerText();
 assert.match(text,/OT-QA-513/);
 assert.match(text,/Trabajo sintético norte/);
 assert.match(text,/Norte QA 501/);
 assert.doesNotMatch(text,/Sur QA 502/);
 const print=modal.getByRole('button',{name:/Imprimir/});
 async function attempt(){
  assert.equal(await modal.locator('iframe').evaluate(el=>el.contentWindow.print.name==='qaPrint'&&Object.getOwnPropertyDescriptor(el.contentWindow,'print').writable===false),true);
  await print.click();
 }
 await attempt();
 await page.waitForFunction(()=>__moduleAudit.notes.some(m=>m.includes('Bloqueo sintético QA')));
 assert.equal(await page.evaluate(()=>printAttempts.length),1);
 assert.equal(await print.isEnabled(),true);
 assert.equal(await frame.locator('body').innerText(),text);
 await attempt();
 await page.waitForFunction(()=>printAttempts.length===2);
 assert.equal(await print.isEnabled(),true);
 await modal.getByRole('button',{name:'Cerrar'}).click();
 await modal.waitFor({state:'detached'});
 await trigger.waitFor();
 const result=await page.evaluate(()=>({prints:printAttempts.length,same:otBaseline===JSON.stringify(fixtureRoot.sisventas.ordenes_trabajo.otNorte),key:otActualId,writes:__moduleAudit.writes.length}));
 sub.diagnostic(JSON.stringify(result));
 assert.deepEqual(result,{prints:2,same:true,key:'otNorte',writes:0});
}
