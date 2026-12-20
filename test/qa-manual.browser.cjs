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
test('Alta manual RAM',async t=>{
 const data={sisventas:{proveedores:{a:{nombre:'A',activo:true}}}},role='admin',origin='producto';
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])await t.test(String(width),async sub=>{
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
 await page.goto('https://agenda.invalid/#/productos');
 const button=page.locator('[onclick="abrirFormProducto(null)"]:visible');
 await button.waitFor();
 await page.evaluate(()=>{
 window.saved=[];window.codes=0;
 window.reservarCodigoProductoAutomatico=async()=>{codes++;return 'P-101'};
 window.fbGuardarProducto=async(data,old,current)=>{if(!current())throw Error('session');saved.push(structuredClone(data));return true};
 });
 await button.click();
 await page.fill('#pf-nombre','Cámara taller');
 await page.click('[onclick="agregarFilaProveedor()"]');
 await page.selectOption('.pf-provider-name select','referencia-de-valor');
 const price=page.locator('input[oninput*="editarPrecioProveedorMoneda"][oninput*="ARS"]:visible').first();
 await price.fill('16450');await price.press('Tab');
 await page.click('#btn-guardar-producto');
 await page.waitForFunction(()=>__moduleAudit.notes.some(n=>n.includes('Completá Costo')));
 const rejected=await page.evaluate(()=>({focus:document.activeElement.id,codes,saved:saved.length}));
 console.log(width,rejected);
 assert.deepEqual(rejected,{focus:'pf-precio-gremio',codes:0,saved:0});
 await page.fill('#pf-precio-gremio','16450'); await page.fill('#pf-margen-deseado','40'); await page.click('#btn-guardar-producto');
 await page.waitForFunction(()=>saved.length===1);
 const {p,c}=await page.evaluate(()=>({p:saved[0],c:codes}));
 assert.equal(c,1);assert.equal(p.venta,23030);assert.equal(p.compra,16450);assert.equal(p.proveedores[0].url,'');assert.equal(p.proveedores[0].actualizadoOrigen,'manual');assert.equal(p.codWeb,'');assert.equal(p.proveedores[0].proveedorKey,'referencia-de-valor');
 assert.equal(p.proveedores[0].precio,16450);
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 }finally{console.log(width,errors,blocked,await page.evaluate(()=>[location.hash,__moduleAudit.notes,window.saved?.[0]?.proveedores,document.querySelector('.pf-provider-name')?.innerText]));}
 });
});
