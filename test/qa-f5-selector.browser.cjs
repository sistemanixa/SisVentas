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
  window.SISVENTAS_FUNCTIONS.cotizadorProveedor=location.origin;isAuthenticated=true;currentRole=role;currentUserUid=data.actor.uid;fbAuth.currentUser.uid=currentUserUid;fixtureRoot.sv_usuarios[currentUserUid]={...fixtureRoot.sv_usuarios.fixture,uid:currentUserUid};delete data.actor;currentUser='Persona ficticia';currentUserEmail='fixture@example.invalid';
  const config=structuredClone(PERMISOS_DEFAULT);
  if(deny)config[role].acciones={agenda:{crear:false}};
  fixtureRoot.sv_permisos=data.sv_permisos;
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

const a=assert;
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {openTrial}=require('../cotizador/claim-sale-retire-trial-v4');
const {openPointTrial}=require('../cotizador/claim-sale-point-trial-v4');
const {digest,child,createLaborGuard}=require('../cotizador/labor-guard');
const sale='sisventas/ventas/s',claim='sisventas/reclamos/r',active='sv_claim_sale_creation/v1/bySale/s';
const summary='sv_commercial_pages/v1/records/sales/s';
const request={action:'claim.sale.read',claimKey:'r',saleKey:'s'};
const expected={saleKey:'s',claimKey:'r',claimId:'r',saleId:'V1',date:'2026-12-19',totalCents:10000};
function point(f,uid,override={}){
 const role=f.state.sv_chat_roles[uid].rol;
 const current=()=>({uid,role,base:'demo',session:'one',access:1,revision:1,saleRevision:f.b.commits.length,claimRevision:f.b.commits.length});
 const withSnapshot=async(context,read)=>{
  const copy=structuredClone(f.state),revision=digest(copy);
  const point=p=>Object.hasOwn(override,p)?override[p]:child(copy,p.split('/'));
  return read({base:'demo',context:current(),readPoint:point,
   readClaimAsUser:(path,who)=>({value:point(path),authorized:path===claim&&who.uid===uid&&context.uid===uid,revision:context.claimRevision}),
   revisionOf:path=>path===sale?context.saleRevision:null,isCurrent:()=>digest(f.state)===revision});
 };
 return {current,port:openPointTrial({kind:'v4-fictional',current,withSnapshot})};
}
function reader(f,uid,override){
 return point(f,uid,override).port.read(request);
}
async function reassign(f,to,opId){
 const source=require('./helpers/active-app').readActiveApp().source;
 const fn=source.match(/^function cambiosCreadorComercial\([^]*?^}/m)[0];
 const change=require('node:vm').runInNewContext('('+fn+')');
 const guard=createLaborGuard({store:f.b.store,commercialPages:true,clientAccounts:true,clientHistory:true,
  operationalSummaries:true,saleDeleteRelations:true,saleFinancialDependencies:true});
 await guard.run({uid:'admin',claims:{uid:'admin',svAccessVersion:1},mode:'user',role:'admin',operation:'demo-reassign',opId,transportDigest:digest({sale,to})},async scope=>{
  const original=await scope.get(sale);
  const changes=structuredClone(change(original,'venta',{uid:to,nombre:'Otro',rol:'vendedor'},'Demo'));
  await scope.update({[sale]:{...original,...changes}});
  return {ok:true,committed:true};
 });
}

async function make(){
 const f=await fixture({sinId:true}),{state,b}=f;
 // Perfiles sintéticos fijos durante todo el ciclo.
 const admin={...f.actor,uid:'admin'};
 f.actor.role='vendedor';
 state.sv_permisos.vendedor=structuredClone(state.sv_permisos.admin);
 state.sv_permisos.admin.acciones={ventas:{eliminar:true},soporte:{eliminar:true}};
 for(const uid of ['u','admin','b','tech','otherOwner']){
  state.sv_chat_roles[uid]={activo:true,rol:uid==='admin'?'admin':'vendedor'};
  state.sv_access_resets[uid]={version:1,required:false};
 }
 const permissions=digest(state.sv_permisos);
 await f.open().create(f.command);
 const event=b.get(active),origin='sv_labor_receipts/'+f.command.id,old=b.get(origin);
 a.equal(event.creation.actorUid,'u');
 a.equal(b.get(claim).id,undefined);a.equal(b.get(claim).numero,undefined);
 a.equal(b.get(sale).reclamoId,'r');
 await reassign(f,'b','assign-demo-01');
 a.equal(b.get(summary).ownerUid,'b');
 a.deepEqual(b.get(active),event);

 return f;
}
test('F5 selector y retiro',async t=>{
 const f=await make(),initial=digest(f.state);
 const browser=await require('playwright').chromium.launch({headless:true,executablePath:process.env.SV_CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());

 for(const width of [390,1280])for(const uid of ['u','b','admin','otherOwner','tech','tecnico']){

 await t.test(width+' '+uid,async sub=>{
 const allowed=['u','b','admin'].includes(uid),origin='trial',deny=false;
 const trial=uid==='tecnico'?null:point(f,uid);
 const actor=trial?.current()||{uid,role:'tecnico',revision:1},role=actor.role;
 const data={actor,sv_permisos:structuredClone(f.state.sv_permisos),sv_chat_roles:{[uid]:{activo:true,rol:role}},sisventas:{reclamos:{r:f.b.get(claim)}}};
 if(!trial)delete data.sv_permisos;
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width,height:900}});
  sub.after(()=>ctx.close());
  const errors=[],blocked=[];
  const files={'/':html,'/mock.js':read('test/fixtures/module-audit-bootstrap.js')+'\n;('+seed+')('+JSON.stringify(role)+');','/start.js':'('+start+')(...'+JSON.stringify([role,origin,deny,data])+');'};
  if(skin){
   files['/sv-ui.js']=overlay('favorites.js')+';'+overlay('sv-ui.js');
   files['/sv-ui.css']=overlay('sv-ui.css')+'\n'+overlay('inbox.css');
  }


 if(!trial)files['/start.js']=files['/start.js'].replace('fixtureRoot.sv_permisos=data.sv_permisos;','fixtureRoot.sv_permisos=SVPermissionIndex.build(config);');
 let requests=0,denial=null,full=0;
  await ctx.routeWebSocket('**/*',socket=>socket.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(p.startsWith('/comerciales/ventas'))full++;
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
   await page.goto('https://agenda.invalid/#/soporte');

 await page.exposeFunction('demoRead',async input=>{
  requests++;assert.deepEqual(input,{action:'claim.sale.read',claimKey:'r',saleKey:'s'});
  try{return await trial.port.read(input);}catch(e){denial=e.code;throw e;}
 });
 await page.addScriptTag({content:read('test/helpers/claim-sale-view-trial.js')});
 await page.waitForSelector('#sp-lista [onclick^="spAbrirModal"]');
 await page.evaluate(actor=>{
  const region=document.createElement('output');region.id='qa-detail';region.hidden=true;
  document.getElementById('sp-modal-ot-link').after(region);
  window.qaMount=SVClaimSaleViewTrialV4.installSelector({kind:'v4-fictional',root:window,region,current:()=>actor,port:{read:window.demoRead}});
 },actor);
 await page.locator('#sp-lista [onclick^="spAbrirModal"]').first().click();
 await page.locator('#sp-modal').waitFor();
 const button=page.locator('#sp-modal button[onclick="spVerVenta()"]');
 if(!trial){assert.equal(await button.count(),0);assert.equal(requests,0);}
 else{
 await button.click();
 const region=page.locator('#qa-detail');
 await page.waitForFunction(()=>document.querySelector('#qa-detail').textContent.startsWith('Venta '));
 assert.equal(await region.innerText(),allowed?'Venta V1 · Reclamo vinculado · 19/12/2026 · Total $ 100,00':'Venta de reclamo no disponible.');
 assert.equal(requests,1);assert.equal(denial,allowed?null:'SV_CLAIM_SALE_DENIED');
 assert.equal(await region.isVisible(),true);assert.equal(await page.evaluate(()=>SP_MODAL_KEY),'r');
 await page.evaluate(()=>{isAuthenticated=false;fbAuth.currentUser=null;document.dispatchEvent(new Event('sisventas:session-ended'));});
 assert.equal(await region.textContent(),'');assert.equal(await region.isVisible(),false);
 }
 assert.equal(await page.evaluate(()=>__moduleAudit.writes.length),0);
 assert.equal(full,0);assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 }finally{console.log(width,uid,requests,denial,full,errors,blocked,await page.evaluate(()=>[currentRole,location.hash,window.SP_MODAL_KEY,document.querySelector('#qa-detail')?.textContent,window.PERMISOS_ROLES?.[currentRole]?.indiceRevision,__moduleAudit.notes]));}
 });
 }
 assert.equal(digest(f.state),initial);
});
