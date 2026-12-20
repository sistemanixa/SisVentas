'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const skin=process.env.SV_QA_SKIN;
const overlay=file=>fs.readFileSync(path.resolve(skin,file),'utf8');
const html=read('index.html').replace(/<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,(tag,src)=>
 /^https?:/.test(src)||/\/(firebase|security-storage|user-access|release-permissions|offline-core|private-finance-portal)\.js/.test(src)?'':tag)
 .replace(/<link\b[^>]*href=["']https?:[^>]*>/gi,'').replace('<head>','<head><script src="/mock.js"></script>').replace('</head>',skin?'<link rel="stylesheet" href="/sv-ui.css"></head>':'</head>').replace('</body>',skin?'<script src="/sv-ui.js"></script></body>':'</body>').replace('</body>','<script src="/start.js"></script></body>');
function seed(role){
 window.fbApp={options:{databaseURL:'https://agenda-db.invalid'}};
 fbDB.app=fbAuth.app=fbApp;
 fbAuth.currentUser.getIdTokenResult=async()=>({token:'fixture',claims:{}});
 fixtureRoot.sv_usuarios.fixture.rol=fixtureRoot.sv_chat_roles.fixture.rol=role;
 const d=new Date(),fecha=[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
 fixtureRoot.sisventas.agenda={uno:{descripcion:'Visita QA',fecha,hora:'09:00',tipo:'evento'}};
}
function start(role,origin,deny,data){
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
  Object.assign(fixtureRoot.sisventas,data.sisventas);
  delete data.sisventas;
  Object.assign(fixtureRoot,data);
  window.SVOTChecklist.install({get:fbGet,ref:fbRef,serverTimestamp:fbServerTimestamp,onValue:fbOnValue,update(){throw Error('No se permiten escrituras');}});
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>{_svAbrirRutaActual();fbCargarTodo();});
 });
}
async function tree(){
 const sales={sale1:{id:'V-FICTION-1',fecha:'2026-11-06',cliente:'Cliente ficticio',clienteFbKey:'c',responsableUid:'fixture',reclamoKey:'r1',otId:'o1',otNumero:'OT-FICTION-1',items:[{cod:'DEMO-1',desc:'Equipo ficticio',productoFbKey:'p',qty:1,punit:1000,sub:1000,costoUnitarioCompra:100}],subtotal:1000,iva:0,total:1000,estadoPago:'pendiente_pago',pagos:[]}};
 const link={cliente:'Cliente ficticio',clienteFbKey:'c',asignadoUid:'fixture',creadoPorUid:'fixture',ventaKey:'sale1',ventaId:'V-FICTION-1'};
 const data={sisventas:{reclamos:{r1:{...link,id:'R-QA-01',estado:'ot_activa',descripcion:'Visita QA Norte',otKey:'o1',otId:'OT-FICTION-1'},r2:{...link,id:'R-QA-02',estado:'nuevo',descripcion:'Otro asunto'}},ordenes_trabajo:{o1:{...link,id:'OT-FICTION-1',reclamoKey:'r1',estado:'programada',fecha:'2026-11-07',materiales:[],tecnico:'Persona ficticia',_svReadRevision:1}}}};
 const built=await require('../cotizador/commercial-pages-model').build({sales,owner:()=> 'fixture',generation:'postventa-html-fiction'});
 for(const [key,value]of Object.entries(built.patch)){const parts=key.split('/');let node=data;for(const part of parts.slice(0,-1))node=node[part]||(node[part]={});node[parts.at(-1)]=value;}
 data.sv_commercial_pages_config={ready:true,schema:1,generation:built.coverage.generation,searchReady:true,searchSchema:1};
 return {data,sale:{...sales.sale1,fbKey:'sale1'}};
}
test('Soporte, vínculos y retorno',async t=>{
 const {data,sale}=await tree();
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [1280,390])for(const role of ['admin','tecnico'])for(const origin of ['ot','venta','revocar','retirarOT']){
  if(process.env.QA_SP&&!new RegExp(process.env.QA_SP).test([width,role,origin].join(' ')))continue;
  if(role==='tecnico'&&origin==='revocar')continue;
  await t.test([width,role,origin].join(' '),async sub=>{
  const deny=false;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900}});
  sub.after(()=>ctx.close());
  const errors=[],blocked=[];
  const files={'/':html,'/mock.js':read('test/fixtures/module-audit-bootstrap.js')+'\n;('+seed+')('+JSON.stringify(role)+');','/start.js':'('+start+')(...'+JSON.stringify([role,origin,deny,data])+');'};
  if(skin){
   files['/sv-ui.js']=overlay('favorites.js')+';'+overlay('sv-ui.js');
   files['/sv-ui.css']=overlay('sv-ui.css')+'\n'+overlay('inbox.css');
  }

  let release,requests=0;
  const gate=new Promise(resolve=>{release=resolve;});
  sub.after(release);
  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!=='https://agenda.invalid'||req.method()!=='GET'){blocked.push(req.resourceType());return route.abort();}
   if(p==='/laboral/directorio')return route.fulfill({json:{ok:true,empleados:{e:{nombre:'Persona ficticia',activo:true}},cargos:{}}});
   if(p==='/comerciales/ventas/registro/sale1'){
    requests++;
    if(origin==='revocar')await gate;
    return route.fulfill({json:{ok:true,record:sale}});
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
   await page.goto('https://agenda.invalid/#/soporte');
   await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
   const query=page.locator('#sp-busqueda');
   await query.fill('Norte');
   await page.locator('#sp-lista').getByText('Visita QA Norte',{exact:true}).click();
   const modal=page.locator('#sp-modal'),ot=modal.locator('button[onclick^="spVerOT"]'),venta=modal.locator('button[onclick^="spVerVenta"]');
   await modal.waitFor();
   assert.equal(await page.evaluate(()=>SP_MODAL_KEY),'r1');
   await ot.waitFor();
   assert.equal(await venta.count(),role==='admin'?1:0);
   assert.equal(requests,0);
   if(origin==='retirarOT'){
    await page.evaluate(()=>{
     const el=document.getElementById('page-ordentrabajo');
     const observer=new MutationObserver(()=>{
      if(!el.classList.contains('active'))return;
      observer.disconnect();
      window.qaRetired=true;
      isAuthenticated=false;fbAuth.currentUser=null;
      document.dispatchEvent(new Event('sisventas:session-ended'));
     });
     observer.observe(el,{attributes:true,attributeFilter:['class']});
    });
    await ot.click();
    await page.waitForFunction(()=>window.qaRetired&&document.querySelector('#ot-detalle-view').style.display!=='block');
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    assert.equal(await page.locator('#ot-detalle-view').isVisible(),false);
    assert.equal(await page.evaluate(()=>SP_MODAL_KEY),null);
    assert.equal(await page.evaluate(()=>otActualId),null);
   }else if(origin==='ot'){
    await ot.click();
    const detail=page.locator('#ot-detalle-view');
    await detail.waitFor();
    assert.equal(await page.evaluate(()=>otActualId),'o1');
    await detail.locator('button[onclick="volverDesdeDetalleOT()"]').click();
    await detail.waitFor({state:'hidden'});
    sub.diagnostic(JSON.stringify(await page.evaluate(()=>({route:location.hash,list:!!document.querySelector('#ot-list-view')?.getClientRects().length,claim:SP_MODAL_KEY}))));
    assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0);
    assert.equal(await page.evaluate(()=>location.hash),'#/soporte');
   }else if(role==='admin'){
    if(origin==='revocar'){
     const pending=page.waitForRequest(r=>new URL(r.url()).pathname==='/comerciales/ventas/registro/sale1');
     const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/comerciales/ventas/registro/sale1');
     await venta.click();
     await pending;
     await page.evaluate(()=>{isAuthenticated=false;fbAuth.currentUser=null;document.dispatchEvent(new Event('sisventas:session-ended'));});
     release();
     await (await response).finished();
     await page.waitForFunction(()=>!document.querySelector('#sp-modal')?.getClientRects().length);
     assert.equal(await page.locator('#venta-detalle-view').isVisible(),false);
     assert.equal(await page.evaluate(()=>SP_MODAL_KEY),null);
    }else{
     await venta.click();
     const detail=page.locator('#venta-detalle-view');
     await detail.waitFor();
     assert.match(await detail.innerText(),/V-FICTION-1/);
     await detail.getByRole('button',{name:/Volver/}).first().click();
    }
    assert.equal(requests,1);
   }
   if(!['revocar','retirarOT'].includes(origin)){
    await modal.waitFor();
    assert.equal(await page.evaluate(()=>SP_MODAL_KEY),'r1');
    assert.equal(await query.inputValue(),'Norte');
   }
   assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0);
   assert.deepEqual(blocked,[]);
   assert.deepEqual(errors,[]);
  }finally{
   release();
   sub.diagnostic(JSON.stringify({requests,errors,blocked,state:await page.evaluate(()=>({directory:window._empleadosCargaError,status:SVDataReadiness.statusFor('soporte'),access:[permisoModulo('soporte'),svPuedeLeerDominio('reclamos')],display:document.querySelector('#ot-detalle-view').style.display,classes:document.querySelector('.page.active').className,role:currentRole,notes:__moduleAudit.notes,page:location.hash,ticket:SP_MODAL_KEY,ot:otActualId,writes:__moduleAudit.writes.length,reads:__moduleAudit.reads.slice(-4).map(r=>r.path)})).catch(()=>null)}));
  }
 });
 }
});
