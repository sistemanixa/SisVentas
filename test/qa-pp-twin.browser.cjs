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
test('PP gemelos, rechazo y descarte',async t=>{
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const width of [390,1280])for(const dest of ['rechazo']){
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
   const eye=page.locator('[data-budget-view="manualQA"]:visible').first();
   await eye.waitFor();
   files.saved=await page.evaluate(()=>beforeDocs);

    const search=page.locator('#ppto-buscar');

   const detail=page.locator('#ppto-detalle-view'),form=page.locator('#ppto-form-view'),field=page.locator('#pp-titulo-solucion');
   async function open(key,num){
    await search.fill(num);
    const row=page.locator('[data-budget-view="'+key+'"]:visible').first().locator('xpath=ancestor::tr[1]');
    await row.getByText(num,{exact:false}).first().click();
    await detail.waitFor();
    await page.waitForFunction(n=>document.querySelector('#ppto-det-numero').innerText===n,num);
    assert.equal(await page.locator('#ppto-det-numero').innerText(),num);
   }
   async function edit(key,address){
    await detail.getByRole('button',{name:/Editar/}).first().click();
    await field.waitFor();
    assert.equal(await page.evaluate(()=>window._pptoEditandoFbKey),key);
    assert.equal(await field.inputValue(),'Título común');
    assert.ok((await page.locator('#pp-domicilio-seleccion').innerText()).includes(address));
   }
   async function list(){
    await detail.locator('[onclick="volverListaPpto()"]').click();
    await search.waitFor();
   }
   await open('manualQA','PP-QA-817');await edit('manualQA','Norte QA 501');
   await field.fill('Cambio norte rechazado');
   await form.getByRole('button',{name:/Guardar borrador/}).click();
   await page.waitForFunction(()=>tries.length&&__moduleAudit.notes.some(n=>/error|rechazo|no se pudo|permiso/i.test(n)));
   assert.equal(await field.inputValue(),'Cambio norte rechazado');
   await form.locator('[onclick="volverListaPpto()"]').click();
   await page.getByRole('button',{name:'Volver sin guardar',exact:true}).click();
   await list();
   await open('manualSur','PP-QA-818');await edit('manualSur','Sur QA 502');
   await form.locator('[onclick="volverListaPpto()"]').click();
   await list();
   await open('manualQA','PP-QA-817');await edit('manualQA','Norte QA 501');
   await form.locator('[onclick="volverListaPpto()"]').click();await list();
   await search.fill('');
   await page.click('#tab-borradores');
   const drafts=page.locator('#ppto-list-view');
   const discard=drafts.getByRole('button',{name:'Descartar',exact:true});
   await discard.first().waitFor();
   const card=discard.filter({visible:true});
   const beforeDiscard=await card.count();
   await search.fill('Cambio norte rechazado');
   await card.first().waitFor();
   assert.equal(await card.count(),1);
   await card.click();
   await page.getByRole('button',{name:'Confirmar',exact:true}).click();
   await card.waitFor({state:'hidden'});
   await search.fill('');
   const afterDiscard=await card.count();
   await page.waitForFunction(()=>Object.values(fixtureRoot.sv_borradores.fixture).some(d=>d.deleted));
   const changes=await page.evaluate(()=>Object.values(fixtureRoot.sv_borradores.fixture).map(d=>{
    if(d.deleted)return 'descartado';
    const fields=d.data.fields.filter((v,i)=>JSON.stringify(v)!==JSON.stringify(d.baseData.fields[i])).map(v=>v.id);
    const row=d.data.rows[0],base=d.baseData.rows[0];
    const delta=Object.keys({...row,...base}).filter(k=>JSON.stringify(row[k])!==JSON.stringify(base[k])).map(k=>typeof row[k]==='object'?[k,Object.keys({...row[k],...base[k]}).filter(n=>row[k][n]!==base[k]?.[n])]:[k,base[k],row[k]]);
    return [d.data.edit,delta,Object.keys(d.data).filter(k=>JSON.stringify(d.data[k])!==JSON.stringify(d.baseData[k])),fields];
   }));
   sub.diagnostic(JSON.stringify({beforeDiscard,afterDiscard,changes}));
   await page.click('#tab-todos');
   await open('manualQA','PP-QA-817');
   await detail.getByRole('button',{name:'Aprobar presupuesto',exact:true}).first().click();
   await page.getByText(/Aprobar internamente este presupuesto/).waitFor();
   await page.getByRole('button',{name:'Cancelar',exact:true}).click();
   await edit('manualQA','Norte QA 501');
   assert.deepEqual(await page.evaluate(()=>tries),['sisventas/presupuestos/manualQA']);
   assert.equal(await page.evaluate(()=>JSON.stringify(fixtureRoot.sisventas.presupuestos)),files.saved);
   assert.ok(await page.evaluate(()=>__moduleAudit.writes.every(x=>x.path.startsWith('sv_borradores/fixture/'))));
   assert.equal(beforeDiscard,1,'Sólo el cambio rechazado debería figurar pendiente');
   assert.equal(afterDiscard,0);
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  }finally{
   console.log(width,errors,blocked,await page.evaluate(()=>[window.tries,__moduleAudit.notes,document.querySelector('.page.active')?.innerText.slice(-350),Array.from(document.querySelectorAll('button')).filter(x=>x.offsetWidth&&/Aprobar|Descartar|Cancelar|Aceptar/.test(x.innerText)).map(x=>x.innerText)]));
  }
 });
 }
});
