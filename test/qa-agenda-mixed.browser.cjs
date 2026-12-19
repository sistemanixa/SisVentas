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
  window.qaClicks=[];
  document.addEventListener('click',e=>{
   const el=e.target.closest('[onclick]');
   if(el)queueMicrotask(()=>qaClicks.push([el.getAttribute('onclick')?.slice(0,60),e.defaultPrevented,document.querySelector('.page.active')?.id]));
  },true);
  window.originalOpen=window.agAbrirNuevoEvento;
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>{showPage(origin);svCargarDatosDePaginaActual(origin);});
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
test('Agenda completa',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const via of process.env.SV_AG_ONE?['button']:['nav','button','productos'])await t.test(via,async sub=>{
  const role='admin',origin='dashboard',deny=false;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
  sub.after(()=>ctx.close());
  const errors=[],lazy=[],blocked=[];
  let navigating=false;
  const files={'/':html,'/mock.js':read('test/fixtures/module-audit-bootstrap.js')+'\n;('+seed+')('+JSON.stringify(role)+');','/start.js':'('+start+')(...'+JSON.stringify([role,origin,deny])+');'};
  if(skin){
   files['/sv-ui.js']=overlay('favorites.js')+';'+overlay('sv-ui.js');
   files['/sv-ui.css']=overlay('sv-ui.css')+'\n'+overlay('inbox.css');
  }
  if(skin)files['/js/modules/sales-dashboard.js']=read('js/modules/sales-dashboard.js').replace('if(agenda&&row&&row.parentNode&&agenda.nextElementSibling!==row) row.parentNode.insertBefore(agenda,row);','');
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
   await page.goto('https://agenda.invalid/');
   await page.locator('#page-'+origin+'.active').waitFor();
   await page.locator('#page-dashboard:not(.sv-data-pending) #dash-agenda-card').waitFor();
   await page.evaluate(()=>notify('Aviso de control QA'));
   await page.locator('#notif').waitFor();
   navigating=true;
   const nav=async name=>{
    await page.locator('.sidebar').first().hover();
    await page.locator(".nav-item[onclick*=\"'"+name+"'\"]").first().click();
    await page.locator('#page-'+name+'.active').waitFor();
   };
   const button=async()=>{await page.locator("#dash-agenda-card").scrollIntoViewIfNeeded();await page.locator('button[onclick="dashAbrirAgenda()"]').click();};
   if(via==='productos')await nav('productos');
   if(via==='button')await button();
   else await nav('agenda');
   await page.locator('#page-agenda.active').waitFor();
   await page.waitForFunction(()=>window._agEstadoLectura==='ready'&&AG_DATA.length===1&&AG_DATA[0].descripcion==='Visita QA');
   const before=await page.evaluate(state);
   sub.diagnostic(JSON.stringify(before));
   const btn=page.locator('#page-agenda button[onclick="agAbrirNuevoEvento()"]'),desc=page.locator('#ag-ev-desc');
   if(!deny||await btn.isVisible()&&await btn.isEnabled())await btn.click();
   if(deny)assert.equal(await desc.isVisible(),false);
   else for(let i=0;i<2;i++){
    if(i)await btn.click();
    await desc.waitFor();
    assert.equal(await desc.inputValue(),'');
    assert.equal(await desc.evaluate(e=>document.activeElement===e),true);
    await desc.fill('QA cancelar');
    await page.locator('#ag-modal-nuevo').getByText('Cancelar',{exact:true}).click();
    await desc.waitFor({state:'hidden'});
   }
   if(via==='productos'){
    await nav('dashboard');
    await button();
    await page.locator('#page-agenda.active').waitFor();
   }
   if(skin)assert.ok(before.skin);
   assert.ok(before.notes.includes('Aviso de control QA'));assert.equal(before.role,role);
   assert.ok(before.uid&&before.app&&before.host&&before.guard&&before.read);
   assert.equal(before.create,!deny);
   assert.equal((await page.evaluate(state)).writes,0);
   assert.deepEqual(errors,[]);
  }finally{sub.diagnostic(JSON.stringify({errors:errors.slice(0,5),lazy,blocked,after:await page.evaluate(state).catch(e=>e.message)}));}
 });
});
