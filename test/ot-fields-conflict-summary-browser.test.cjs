'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const {createRequire} = require('node:module');

const sourceRoot = path.resolve(process.env.SV_OT_FIELDS_SOURCE_ROOT || path.join(__dirname, '..'));
const fromSource = createRequire(path.join(sourceRoot, 'index.js'));
const {chromium} = fromSource('playwright');
const {start} = fromSource('./test/fixtures/commercial-full-app.cjs');
const {apply} = fromSource('./test/helpers/labor-ui-flow.cjs');
const {scan} = fromSource('./scripts/lib/record-list-activation.cjs');
const History = fromSource('./cotizador/client-history-model');
const installedChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome = process.env.SV_TEST_CHROME || (fs.existsSync(installedChrome) ? installedChrome : chromium.executablePath());
const skip = fs.existsSync(chrome) ? false : 'A local Chromium is required. Set SV_TEST_CHROME.';
const date = '2026-12-04';
const current = 'ot-summary-fixture';
const another = 'ot-overlap-fixture';
const prefix = 'X'.repeat(100);

async function seed(backend) {
 const row = {
  id:'OT-FIXTURE', estado:'pendiente', cliente:'Cliente ficticio', clienteFbKey:'c',
  fecha:date, hora:'09:00', horaFin:'11:00', duracion:'2 horas',
  tipoVisita:'Instalación nueva', _svListRevision:1, _svListOperation:'fixture'
 };
 apply(backend.state, {
  ['sisventas/ordenes_trabajo/'+current]:row,
  ['sisventas/ordenes_trabajo/'+another]:{
   ...row,id:'OT-42',cliente:'CLIENTE OCULTO',obs:'NOTA OCULTA',dir:'DIRECCIÓN OCULTA',
   hora:'09:30',horaFin:'10:30',duracion:'1 hora',tipoVisita:'Mantenimiento'
  },
  'sisventas/agenda/meeting':{
   fecha:date,hora:'10:00',horaFin:'10:20',tipo:'interno',descripcion:'<img src=x onerror=alert(1)>',
   notas:'NOTA AGENDA OCULTA'
  },
  'sisventas/agenda/wrapping':{fecha:date,hora:'10:15',horaFin:'10:35',tipo:'reclamo',descripcion:prefix},
  'sisventas/agenda/remaining':{fecha:date,hora:'10:30',horaFin:'10:55',tipo:'interno',descripcion:'Cuarto cruce'},
  'sisventas/agenda/adjacent':{fecha:date,hora:'11:00',horaFin:'12:00',descripcion:'Sin cruce'},
  'sisventas/agenda/legacy':{
   fecha:date,hora:'09:30',horaFin:'10:30',tipo:'instalacion',descripcion:'Instalación pendiente ficticia',ventaId:'V-FIXTURE'
  },
  'sisventas/agenda/anotherDay':{fecha:'2026-12-08',hora:'10:00',horaFin:'10:20',descripcion:'Fuera de fecha'}
 });
 const projection=await scan(async p=>backend.get(p));
 apply(backend.state, {'sisventas/listados_resumen':projection.indexes,sv_record_list_config:{schema:1,ready:true}});
 const records=Object.fromEntries(History.domains.map(d=>[d,backend.get('sisventas/'+d)||{}]));
 const customers={clients:backend.get('sisventas/clientes'),structures:{},index:{}};
 const owner=row=>row.responsableUid||'u';
 apply(backend.state,(await History.prepare({records,customers,owner,generation:'fields-summary-ui'})).patch);
}

function installReadOnlyFields() {
 const queries=[];
 const deniedWrites=[];
 window.__otSummaryFixture={queries,deniedWrites};
 window.SVOTFields.install({
  ref:window.fbRef,
  get:(...args)=>window.fbGet(...args),
  query:(ref,...constraints)=>Object.assign({},ref,...constraints),
  orderByChild:field=>({field}),
  startAt:startAt=>({startAt}),
  endAt:endAt=>({endAt}),
  onValue(ref,receive,fail) {
   const {path,field,startAt,endAt}=ref;
   if(path!=='sisventas/agenda'||field!=='fecha'||!startAt||!endAt)throw Error('Consulta ficticia inesperada');
   queries.push({path,field,startAt,endAt});
   return window.fbOnValue(ref,snap=>{
    const rows=Object.entries(snap.val()||{}).filter(([,row])=>row.fecha>=startAt&&row.fecha<=endAt);
    receive({val:()=>Object.fromEntries(rows)});
   },fail);
  },
  update(ref){deniedWrites.push(ref.path);throw Error('Esta prueba de lectura no escribe');}
 });
}

let browser;
test.before(async()=>{if(!skip)browser=await chromium.launch({headless:true,executablePath:chrome});});
test.after(async()=>{await browser?.close();});

for(const width of [390,1280]){
 test('OT shows the Agenda overlap summary without writing at '+width,{timeout:30000,skip},async()=>{
  const local=await start({count:1});
  let context;
  try{
   await seed(local.backend);
   const before=structuredClone(local.backend.state.sisventas);
   const routeOrigin=new URL(local.url).origin;
   context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   const blockedWrites=[];
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==routeOrigin)return route.abort();
    if(request.method()!=='GET'&&!(request.method()==='POST'&&url.pathname==='/laboral/capacidades')){
     blockedWrites.push(url.pathname);
     return route.abort();
    }
    if(url.pathname==='/fixture-start.js'){
     const response=await route.fetch({maxRedirects:0});
     return route.fulfill({response,body:(await response.text())+'\n('+installReadOnlyFields.toString()+')();'});
    }
    return route.continue();
   });
   const page=await context.newPage();
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   page.setDefaultTimeout(8000);
   await page.addInitScript(()=>localStorage.setItem('nixa_dark','1'));
   await page.goto(local.url,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelectorAll('#ventas-tbody tr').length===1);await require('./helpers/ot-point-reader-setup.cjs').installOTPointReader(page);
   await page.evaluate(()=>{
    __moduleAuditSourceControl.release('productos');
    __moduleAuditSourceControl.release('empleados');
    fbCargarEmpleados();
    showPage('ordentrabajo');
    svCargarDatosDePaginaActual('ordentrabajo');
   });
   await page.waitForFunction(()=>window._otsDatosCargados&&window.otData?.length===2&&!document.querySelector('#page-ordentrabajo.sv-data-pending'));
   await page.evaluate(key=>abrirOTConCarga(key),current);
   await page.locator('#ot-detalle-view').waitFor({state:'visible'});
   await page.getByRole('button',{name:/1 Cliente$/}).click();
   await page.locator('#ot-det-fecha').waitFor({state:'visible'});

   const box=page.locator('#ot-programacion-aviso');
   const summary=box.locator('#ot-programacion-aviso-detalle');
   const rows=[
    '09:30–10:30 · Mantenimiento · OT-42',
    '10:00–10:20 · Actividad interna · <img src=x onerror=alert(1)>',
    '10:15–10:35 · Reclamo · '+prefix.slice(0,77)+'…',
    '1 actividad más'
   ];
   await summary.getByText(rows.at(-1),{exact:true}).waitFor({state:'visible'});
   assert.deepEqual(await summary.locator('li').allTextContents(),rows);
   assert.match(await box.locator('#ot-programacion-aviso-texto').textContent(),/\(4\)/);
   assert.equal(await box.getAttribute('role'),'status');
   assert.equal(await summary.locator('img').count(),0);
   assert.doesNotMatch(await box.textContent(),/OCULT[AO]|ot-overlap-fixture|Cuarto cruce|Sin cruce|Instalación pendiente|Fuera de fecha/);
   assert.equal(await summary.evaluate(list=>{
    const bounds=list.parentElement.getBoundingClientRect(),detail=list.getBoundingClientRect();
    return detail.left>=bounds.left&&detail.right<=bounds.right+1&&list.scrollWidth<=list.clientWidth+1
     &&document.documentElement.scrollWidth<=innerWidth+1;
   }),true,'Summary and long references fit inside the warning');
   const agenda=box.getByRole('button',{name:'Ver Agenda'});
   assert.equal(await agenda.isEnabled(),true);
   if(process.env.SV_OT_FIELDS_BROWSER_ARTIFACTS){
    const target=path.resolve(process.env.SV_OT_FIELDS_BROWSER_ARTIFACTS);
    fs.mkdirSync(target,{recursive:true});
    await box.screenshot({path:path.join(target,'ot-agenda-overlap-'+width+'.png')});
   }

   async function setAgendaAccess(moduleAllowed,domainAllowed){
    await page.evaluate(({moduleAllowed,domainAllowed})=>{
     const previous=window.__otSummaryFixture.access ||= {module:window.permisoModulo,domain:window.svPuedeLeerDominio};
     window.permisoModulo=key=>key==='agenda'?moduleAllowed:previous.module(key);
     window.svPuedeLeerDominio=key=>key==='agenda'?domainAllowed:previous.domain(key);
     document.dispatchEvent(new Event('sisventas:data-state-changed'));
    },{moduleAllowed,domainAllowed});
   }
   await setAgendaAccess(true,false);
   await summary.waitFor({state:'detached'});
   assert.match(await box.textContent(),/\(4\)/);
   await setAgendaAccess(false,true);
   assert.equal(await agenda.isDisabled(),true);
   assert.equal(await summary.count(),0);
   await setAgendaAccess(true,true);
   assert.equal(await agenda.isEnabled(),true);
   assert.deepEqual(await summary.locator('li').allTextContents(),rows);
   const audit=await page.evaluate(()=>({
    queries:window.__otSummaryFixture.queries,
    deniedWrites:window.__otSummaryFixture.deniedWrites,
    sdkWrites:__moduleAudit.writes,
    agendaReads:__moduleAudit.reads.filter(r=>r.path==='sisventas/agenda'&&r.page==='page-ordentrabajo').map(r=>r.type)
   }));
   assert.deepEqual(audit.queries,[{path:'sisventas/agenda',field:'fecha',startAt:'2026-12-03',endAt:'2026-12-05'}]);
   assert.deepEqual(audit.agendaReads,['subscribe','get']);
   assert.deepEqual(audit.deniedWrites,[]);
   assert.deepEqual(audit.sdkWrites,[]);
   assert.deepEqual(blockedWrites,[]);
   assert.deepEqual(errors,[]);
   assert.deepEqual(local.backend.commands,[]);
   assert.deepEqual(local.backend.state.sisventas,before);
  }finally{
   await context?.close();
   local.server.closeAllConnections();
   await new Promise(resolve=>local.server.close(resolve));
  }
 });
}
