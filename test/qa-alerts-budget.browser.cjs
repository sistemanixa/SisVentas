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
  if(origin==='dashboard'){
  const list=Array.from({length:7},(_,i)=>({id:'qa_urgente_'+i,tipo:'ot',urgente:true,titulo:'Orden pendiente de atención '+(i+1),sub:'Visita de instalación y revisión de equipos en domicilio de prueba',accion:{tipo:'ot',id:'qa_ot_'+i,label:'Ver orden'}}));
  let ready=false;
  window.obtenerNotificacionesSisVentas=()=>ready?structuredClone(list):[];
  window.qaArrive=()=>{ready=true;document.dispatchEvent(new Event('sisventas:notificaciones-actualizadas'));};
  }else{
  const docs=fixtureRoot.sisventas.presupuestos=JSON.parse(sessionStorage.getItem("qa-docs"))||{manualQA:{
   id:'PP-QA-817',fecha:svFechaLocalISO(),vence:'2099-01-01',estado:'borrador',responsableUid:'fixture',responsableRevision:1,
   tituloSolucion:'Título inicial',cliente:'Cliente ficticio',clienteFbKey:'c',descuentoGeneral:0,conIva:false,total:800,subtotal:800,
   items:[{cod:'DEMO-1',productoFbKey:'p',desc:'Producto ficticio',qty:4,punit:200,sub:800,costoUnitarioCompra:100,costoTotalCompra:400,costoVersion:1}]
  }};
  const sdk=window.fbRunTransaction;
  sessionStorage.setItem('qa-docs',JSON.stringify(docs));
  window.ppAttempts=Number(sessionStorage.getItem('qa-attempts')||0);
  window.fbRunTransaction=async(ref,change,options)=>{
   if(ref.path.startsWith('sv_borradores/fixture/'))return sdk(ref,change,options);
   if(ref.path!=='sisventas/presupuestos/manualQA')throw Error('Ruta fuera de ensayo');
   const next=change(structuredClone(docs.manualQA));
   if(next===undefined)return {committed:false,snapshot:snapshot(docs.manualQA)};
   window.ppAttempts++;sessionStorage.setItem('qa-attempts',String(ppAttempts));
   if(origin==='reject')throw Object.assign(Error('Rechazo QA'),{code:'PERMISSION_DENIED'});
   docs.manualQA=structuredClone(next);sessionStorage.setItem('qa-docs',JSON.stringify(docs));
   return {committed:true,snapshot:snapshot(docs.manualQA)};
  };
  }
  window.qaClicks=[];
  document.addEventListener('click',e=>{
   const el=e.target.closest('[onclick]');
   if(el)queueMicrotask(()=>qaClicks.push([el.getAttribute('onclick')?.slice(0,60),e.defaultPrevented,document.querySelector('.page.active')?.id]));
  },true);
  window.originalOpen=window.agAbrirNuevoEvento;
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>{if(origin==="dashboard"){showPage(origin);svCargarDatosDePaginaActual(origin);return;}window._svInicioTrasRecarga?.();_svAbrirRutaActual();svCargarDatosDePaginaActual(_svPaginaDesdeRuta());});
 });
}
function state(){
 const chain=[];
 for(let e=document.querySelector('button[onclick="dashAbrirAgenda()"]');e;e=e.parentElement)chain.push([e.id||e.className,getComputedStyle(e).display,getComputedStyle(e).visibility,Math.round(e.getBoundingClientRect().y),e.offsetWidth,e.offsetHeight]);
 const card=document.querySelector('#dash-agenda-card');
 const rules=[];
 function scan(sheet){for(const r of sheet.cssRules||[]){
  if(card&&r.style?.visibility&&r.selectorText&&card.matches(r.selectorText))rules.push(r.selectorText);
  if(r.cssRules)scan(r);
 }}
 for(const sheet of document.styleSheets)scan(sheet);
 return {denied:__moduleAudit.blocked.map(b=>b.path),pending:document.querySelector('#page-dashboard [data-sv-data-status]')?.textContent,card:card?.outerHTML.split('>')[0],rules,chain,skin:document.documentElement.classList.contains('aurora'),clicks:window.qaClicks,page:document.querySelector('.page.active')?.id,role:currentRole,uid:currentUserUid===fbAuth.currentUser.uid,
  app:fbDB.app===fbApp&&fbAuth.app===fbApp,revision:PERMISOS_ROLES[currentRole]?.indiceRevision,
  host:window.originalOpen!==window.agAbrirNuevoEvento,guard:!!window.SVGuardedWrites,
  read:svPuedeLeerDominio('agenda'),create:tienePermiso('agenda.crear'),status:window._agEstadoLectura,
  count:AG_DATA.length,focus:document.activeElement.id,notes:__moduleAudit.notes,errors:__moduleAudit.errors.slice(-3),writes:__moduleAudit.writes.length};
}
test('Avisos tardíos y edición de título PP',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const [width,dest] of [[1155,'dashboard'],[1155,'accept'],[1155,'reject'],[390,'accept'],[390,'reject']])await t.test(width+' '+dest,async sub=>{
  const role='admin',origin=dest,deny=false;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:width===1155?1021:900}});
  sub.after(()=>ctx.close());
  const errors=[],lazy=[],blocked=[];
  let navigating=false;
  const files={'/':html,'/mock.js':read('test/fixtures/module-audit-bootstrap.js')+'\n;('+seed+')('+JSON.stringify(role)+');','/start.js':'('+start+')(...'+JSON.stringify([role,origin,deny])+');'};
  if(skin){
   files['/sv-ui.js']=overlay('favorites.js')+';'+overlay('sv-ui.js');
   files['/sv-ui.css']=overlay('sv-ui.css')+'\n'+overlay('inbox.css');
  }
  if(skin&&origin!=='dashboard')files['/js/modules/sales-dashboard.js']=read('js/modules/sales-dashboard.js').replace('if(agenda&&row&&row.parentNode&&agenda.nextElementSibling!==row) row.parentNode.insertBefore(agenda,row);','');
  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!=='https://agenda.invalid'||req.method()!=='GET'){blocked.push(req.resourceType());return route.abort();}
   if(navigating&&req.resourceType()==='script')lazy.push(p);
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
   if(dest==='dashboard'){
   await page.goto('https://agenda.invalid/');
   await page.locator('#page-'+origin+'.active').waitFor();
   await page.locator('#page-dashboard:not(.sv-data-pending) #dash-agenda-card').waitFor();
   const stack=page.locator('.sv-important-alert.is-urgent');
   assert.equal(await stack.count(),0);
   const button=page.locator('button[onclick="dashAbrirAgenda()"]');
   const inspect=el=>{
    const box=el.getBoundingClientRect(),x=box.x+box.width/2,y=box.y+box.height/2,hit=document.elementFromPoint(x,y);
    return {x,y,hit:hit?.className,urgent:!!hit?.closest('.sv-important-alert.is-urgent'),clear:el.contains(hit)};
   };
   const saved=()=>page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('sv_notif_state_')).flatMap(([key,value])=>Object.entries(JSON.parse(value)).map(([id,status])=>[key,id,status])));const before=await saved();

   await button.click({trial:true});
   const initial=await button.evaluate(inspect);
   sub.diagnostic(JSON.stringify({initial,scroll:await page.locator('.content').evaluate(e=>e.scrollTop)}));
   assert.ok(initial.clear);
   await page.mouse.move(initial.x,initial.y);
   await page.mouse.down();
   await page.evaluate(()=>qaArrive());
   await page.waitForFunction(()=>document.querySelectorAll('.sv-important-alert.is-urgent').length===7);
   const first=await button.evaluate(inspect);
   const target=await button.evaluate((el,at)=>{
    const hit=document.elementFromPoint(at.x,at.y);
    return {atOriginal:el.contains(hit),hit:hit?.className,stackHeight:document.querySelector('#sv-important-alert-stack')?.getBoundingClientRect().height};
   },initial);
   sub.diagnostic(JSON.stringify({initial,first,target,deltaY:first.y-initial.y}));
   sub.diagnostic(JSON.stringify({countBeforeRelease:await stack.count()}));await page.mouse.up();

   const result=await page.locator("#page-agenda.active").waitFor({timeout:2500}).then(()=>true,e=>e.message.slice(0,450));
   const after=await page.evaluate(state);
   assert.equal(after.writes,0);
   assert.deepEqual(await saved(),before);
   sub.diagnostic(JSON.stringify({result,stored:before.length,writes:after.writes}));assert.equal(before.length,0);assert.equal(result,true);
   assert.ok(first.clear,'Centro ocupado');assert.ok(target.atOriginal,'El botón se desplazó fuera del puntero');
   await page.locator('#page-agenda.active').waitFor();
   const open=page.locator('#page-agenda button[onclick="agAbrirNuevoEvento()"]');
   await open.scrollIntoViewIfNeeded();
   assert.ok((await open.evaluate(inspect)).clear);
   await open.click();
   await page.locator('#ag-ev-desc').waitFor();
   await page.locator('#ag-modal-nuevo').getByText('Cancelar',{exact:true}).click();
   assert.equal((await page.evaluate(state)).writes,0);
   }else{
   const reopen=async()=>{
    await page.reload();
    if(width===390)await page.locator('button[onclick="toggleSidebar()"]:visible').first().click();
    else await page.locator('.sidebar').first().hover();
    await page.locator(".nav-item[onclick*=\"'presupuesto'\"]").first().click();
   };
   await page.goto('https://agenda.invalid/#/presupuesto');
   const eye=page.locator('[data-budget-view="manualQA"]:visible').first();
   await eye.waitFor();
   const records=()=>page.evaluate(()=>fixtureRoot.sisventas.presupuestos);
   const before=await records();
   await eye.locator('xpath=ancestor::tr[1]').getByText('PP-QA-817',{exact:false}).first().click();
   await page.locator('#ppto-detalle-view').getByRole('button',{name:/Editar/}).first().click();
   const field=page.locator('#pp-titulo-solucion');
   assert.equal(await field.inputValue(),'Título inicial');
   await field.fill('Solución actualizada');
   await page.locator('#ppto-form-view').getByRole('button',{name:/Guardar borrador/}).click();
   await page.waitForFunction(()=>window.ppAttempts===1);
   if(dest==='reject'){
    await page.waitForFunction(()=>__moduleAudit.notes.some(n=>/error|rechazo|no se pudo|permiso/i.test(n)));
    assert.deepEqual(await records(),before);
    assert.equal(await field.inputValue(),'Solución actualizada');
    await reopen();
    await page.locator('#tab-borradores').click();
    await page.locator('#ppto-list-view').getByRole('button',{name:'Continuar'}).first().click();
    await field.waitFor();
    assert.equal(await field.inputValue(),'Solución actualizada');
    assert.equal(await page.evaluate(()=>ppAttempts),1);
    assert.deepEqual(await records(),before);
    const paths=await page.evaluate(()=>__moduleAudit.writes.map(w=>w.path));
    sub.diagnostic(JSON.stringify({paths}));
    assert.ok(paths.every(p=>p.startsWith('sv_borradores/fixture/')));
   }else{
    await eye.waitFor();
    const after=await records();
    assert.deepEqual(Object.keys(after),['manualQA']);
    assert.equal(after.manualQA.id,before.manualQA.id);
    assert.equal(after.manualQA.tituloSolucion,'Solución actualizada');
    assert.equal(after.manualQA.total,800);
    assert.equal(await page.evaluate(()=>ppAttempts),1);
    await reopen();
    await eye.click();
    assert.equal(await page.evaluate(()=>ppAttempts),1);
    assert.deepEqual(await records(),after);
    const dialog=page.locator('dialog.sv-bp-dialog[open]');
    await dialog.waitFor();
    assert.match(await dialog.innerText(),/Solución actualizada/);
    assert.doesNotMatch(await dialog.innerText(),/REV\s*1\b/i);
   }
   }
   assert.deepEqual(errors,[]);
  }finally{sub.diagnostic(JSON.stringify({errors:errors.slice(0,5),lazy,blocked,after:await page.evaluate(state).catch(e=>e.message)}));}
 });
});
