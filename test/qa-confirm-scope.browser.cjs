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
  const customers={c:{id:'501',nombre:'Cliente ficticio',dir:'Norte QA 501',activo:true},b:{id:'502',nombre:'Cliente ficticio',dir:'Sur QA 502',activo:true}};
  fixtureRoot.sisventas.clientes=customers;
  const base={fecha:svFechaLocalISO(),vence:'2099-01-01',estado:'borrador',responsableUid:'fixture',responsableRevision:1,
   cliente:'Cliente ficticio',descuentoGeneral:0,conIva:false,total:800,subtotal:800,
   items:[{cod:'DEMO-1',productoFbKey:'p',desc:'Producto ficticio',qty:4,punit:200,sub:800,costoUnitarioCompra:100,costoTotalCompra:400,costoVersion:1}]};
  fixtureRoot.sisventas.presupuestos={
   manualQA:{...base,id:'PP-QA-817',tituloSolucion:'Título común',clienteFbKey:'c',domicilioFbKey:'c',direccion:customers.c.dir},
   manualSur:{...base,id:'PP-QA-818',tituloSolucion:'Título común',clienteFbKey:'b',domicilioFbKey:'b',direccion:customers.b.dir}
  };
  window.beforeDocs=JSON.stringify(fixtureRoot.sisventas.presupuestos);


  customers.b.clientePrincipalFbKey='c';
  fixtureRoot.sisventas.clientes_unificados={g:{esquema:1,nombre:'Cliente ficticio',principalLegacyFbKey:'c',legacyFbKeys:['c','b'],cantidadSedes:2,sedes:{n:{legacyFbKey:'c',legacyId:'501',direccion:'Norte QA 501'},s:{legacyFbKey:'b',legacyId:'502',direccion:'Sur QA 502'}}}};
  fixtureRoot.sisventas.clientes_unificados_indice={c:{clienteKey:'g',sedeKey:'n'},b:{clienteKey:'g',sedeKey:'s'}};
  fixtureRoot.sisventas.ventas={v:{...base,id:'V-QA-817',estado:'nuevo',clienteFbKey:'c',domicilioFbKey:'c',fecha:svFechaLocalISO()}};
  window.original=JSON.stringify(fixtureRoot.sisventas);
  window.calls=[];
  window.SVClientGroupPort={uid:'fixture',databaseId:'qa',db:fbDB,storage:sessionStorage,current:()=>fbAuth.currentUser?.uid==='fixture',reload(){throw Error('reload inesperado')},
   async send(action,payload){
    calls.push([action,payload.target?.clientKey]);
    if(action==='preview')return {...payload,id:crypto.randomUUID(),reviewHash:'a'.repeat(64),stock:[],counts:{agenda:0,clientes:1,cobros_adjuntos:0,cobros_cuenta_adjuntos:0,cobros_grupos:0,credenciales:0,domicilios:1,ordenes_trabajo:0,pagos:0,presupuestos:0,ventas:0}};
    if(action==='cancel')return {...payload,status:'cancelled'};
    throw Error('Acción bloqueada');
   }};
  fixtureRoot.sv_borradores={fixture:{}};
  window.tries=[];
  window.fbRunTransaction=async(ref,change,options)=>{
   if(ref.path.startsWith('sv_borradores/fixture/')){
    const store=fixtureRoot.sv_borradores.fixture,id=ref.key;
    const next=change(structuredClone(store[id]??null));
    if(next!==undefined){
     __moduleAudit.writes.push({path:ref.path});
     store[id]=structuredClone(next);
    }
    return {committed:next!==undefined,snapshot:snapshot(store[id]??null)};
   }
   tries.push(ref.path);
   throw Object.assign(Error('Rechazo QA'),{code:'PERMISSION_DENIED'});
  };
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>{window._svInicioTrasRecarga?.();_svAbrirRutaActual();svCargarDatosDePaginaActual(_svPaginaDesdeRuta());});
 });
}
test('F4 confirmaciones obsoletas',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])for(const dest of ['venta','presupuesto','historial']){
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

  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!=='https://agenda.invalid'||req.method()!=='GET'){blocked.push(req.resourceType());return route.abort();}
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
   await page.goto('https://agenda.invalid/#/presupuesto');

   await page.locator('[data-budget-view="manualQA"]:visible').first().waitFor();
   if(dest!=='presupuesto'){
    const route=dest==='venta'?'detalle':'historialcliente';
    await page.evaluate(route=>showPage(route,null),route);
    await page.waitForFunction(route=>location.hash==='#/'+route&&document.querySelector('.page.active')?.id==='page-'+route,route);
    await page.evaluate(()=>svCargarDatosDePaginaActual(_svPaginaDesdeRuta()));
    await page.waitForFunction(route=>SVDataReadiness.statusFor(route).ready,route);
   }
   await page.evaluate(dest=>{
    const block=()=>{tries.push('write');throw Error('write blocked')};
    window.SVFinancialCommands={...window.SVFinancialCommands,deleteSale:block,detachClaimChild:block};
    window.SVCommercialOwnership={...window.SVCommercialOwnership,confirmDelete:block};
    for(const k of ['fbRemove','fbUpdate','fbSet','fbPush'])window[k]=block;
    window._histDomicilioRaiz='c';window._histDomicilioSeleccionado='c';
    if(dest==='presupuesto')verPpto('manualQA');
    if(dest==='venta')verDetalleVenta('v');
    if(dest==='historial')verHistorialCliente('b');
    const name={venta:'eliminarVenta',presupuesto:'eliminarPpto',historial:'eliminarClienteDesdeHistorial'}[dest];
    const invoke=window[name];
    window[name]=function(...args){return window.pending=Promise.resolve(invoke.apply(this,args));};
   },dest);
   var button=page.locator(({venta:'#venta-detalle-view [onclick^="eliminarVenta("]',presupuesto:'#ppto-detalle-view [onclick*="eliminarPpto("]',historial:'#hc-eliminar-cliente'})[dest]).first();
   for(const stale of [false,true]){
    if(dest==='presupuesto'){
     await page.locator('#ppto-detalle-view').waitFor();
     assert.equal(await page.locator('#ppto-det-numero').innerText(),'PP-QA-817');
     // El detalle no tiene botón de baja. Sólo se ensaya la entrada de producto y su diálogo real.
     await page.evaluate(()=>{eliminarPpto('manualQA')});
    }
    else{
     assert.equal(await page.evaluate(()=>SVDataReadiness.statusFor(_svPaginaDesdeRuta()).ready),true);
     await button.click();
    }
    const ok=page.getByRole('button',{name:dest==='historial'?'Eliminar definitivamente':'Confirmar',exact:true});
    await ok.waitFor();
    await page.getByText(dest==='venta'?/Eliminar la venta V-QA-817/:dest==='presupuesto'?/Eliminar el presupuesto PP-QA-817/:/Sur QA 502/).filter({visible:true}).first().waitFor();
    if(stale){
     await page.evaluate(dest=>{
      if(dest==='historial')seleccionarDomicilioHistorial('c');
      else window._histDomicilioSeleccionado='b';
     },dest);
     await ok.click();
    }else await page.getByRole('button',{name:'Cancelar',exact:true}).click();
    await page.evaluate(async()=>{if(!window.pending)throw Error('Sin operación');await pending;window.pending=null;});
    assert.deepEqual(await page.evaluate(()=>tries),[]);
    assert.equal(await page.evaluate(()=>JSON.stringify(fixtureRoot.sisventas)===original),true);
    if(dest==='historial'){
     assert.deepEqual(await page.evaluate(()=>calls.map(x=>x[0])),stale?['preview','cancel','preview','cancel']:['preview','cancel']);
     assert.equal(await page.evaluate(()=>calls.filter(x=>x[0]==='preview').every(x=>x[1]==='b')),true);
     if(stale)assert.equal(await page.locator('#hc-eliminar-cliente').getAttribute('data-cid'),'c');
    }
   }
   assert.deepEqual(await page.evaluate(()=>__moduleAudit.writes),[]);
   assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
  }finally{sub.diagnostic(JSON.stringify({width,dest,errors,blocked,state:await page.evaluate(()=>({route:location.hash,calls,tries,notes:__moduleAudit.notes,site:window._histDomicilioSeleccionado,writes:__moduleAudit.writes.length,ready:SVDataReadiness.statusFor(_svPaginaDesdeRuta())}))}));}
 });
 }
});
