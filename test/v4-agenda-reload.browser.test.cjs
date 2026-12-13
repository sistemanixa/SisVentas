'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),{chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const files=['core/v4/operation-registry','modules/agenda-time-layout.v1','core/v4/session','core/guarded-writes','core/stock-model-digest','core/ot-firebase-read.v1','core/v4/agenda-controller','core/v4/agenda-bootstrap'];
const html='<div class="page active"><div id="ag-modal-nuevo">'+['desc','fecha','hora','empleado','notas'].map(k=>'<input id="ag-ev-'+k+'">').join('')+
 '<button onclick="window.result=agGuardarEvento()">Guardar</button></div></div>'+
 files.map(f=>'<script src="/js/'+f+'.js"></script>').join('');
function fixture(){
 const app={options:{databaseURL:'https://agenda.invalid'}};
 const old=()=>{throw Error('legacy');};
 Object.assign(window,{fbApp:app,fbDB:{app},fbAuth:{app,currentUser:{uid:'tester',getIdTokenResult:async()=>({token:'fixture',claims:{}})}},
 currentUserUid:'tester',currentRole:'operador',currentUser:'Prueba',isAuthenticated:false,
 PERMISOS_ROLES:{operador:{indiceRevision:1}},SISVENTAS_PERMISOS_ACCION:{'agenda.crear':{modulo:'agenda'}},
 svCapturarContextoOperacion:()=>()=>true,permisoModulo:m=>m==='agenda',svPuedeLeerDominio:d=>d==='agenda',tienePermiso:k=>k==='agenda.crear',
 fbPush:()=>({key:'event_1'}),fbRef:(_,p)=>p,fbGet:async()=>({val:()=>null}),
 fbRunTransaction:async(p,fn)=>{const data=fn(null);if(!data)return {committed:false};
  await window.applyOnce(p,data,Object.values(sessionStorage));throw Error('lost response');},
 SVOTFields:{load:old,current:old,save:old},fbCargarAgenda:old,agGetTodosEventos:old,svConfirm:old,otEstaCerrada:old,
 periodoVacacionesPara:old,svConsultarDisponibilidadVacaciones:old,agGuardarEvento:old,agEliminarEvento:old,
 agGuardarReprogramacion:old,agAbrirNuevoEvento:old,_hide:old,notices:[],notify:t=>notices.push(t)});
 document.addEventListener('DOMContentLoaded',()=>{
  window.isAuthenticated=true;
  document.dispatchEvent(new Event('sisventas:session-ready'));
  queueMicrotask(()=>window.installed=window.agGuardarEvento!==old);
 });
}
test('Agenda v4 conserva el alta por recarga, verifica por GET y no reenvía', {timeout:30000},async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
  let row,submitted=0,confirmed=0,stored,route,mode='different';
  const unexpected=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('applyOnce',(p,data,s)=>{submitted++;route=p;row=data;stored=s;});
  await page.addInitScript(fixture);
  const site='http://127.0.0.1:38471';
  await context.route('**/*',async req=>{
   const u=new URL(req.request().url());
   if(u.origin===site){
    if(u.pathname==='/')return req.fulfill({contentType:'text/html',body:html});
    if(files.some(f=>u.pathname==='/js/'+f+'.js'))return req.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'..',u.pathname))});
   }
   if(u.origin==='https://agenda.invalid'&&u.pathname==='/sisventas/agenda/event_1.json'&&req.request().method()==='GET'){
    confirmed++;
    return req.fulfill({headers:{'access-control-allow-origin':site},json:mode==='different'?{...row,notas:'otro'}:row});
   }
   unexpected.push(u.pathname);return req.abort();
  });
  await page.goto(site);await page.waitForFunction(()=>window.installed);
  await page.fill('#ag-ev-desc','Evento de prueba');await page.fill('#ag-ev-fecha','2026-12-18');
  await page.click('button');a.equal(await page.evaluate(()=>window.result),false);
  a.equal(route,'sisventas/agenda/event_1');a.equal(submitted,1);a.equal(stored.length,1);
  a.deepEqual(Object.keys(JSON.parse(stored[0])).sort(),['hash','key','v']);a.equal(confirmed,0);
  await page.reload();await page.waitForFunction(()=>window.installed&&window.notices.length);
  a.equal(await page.evaluate(()=>sessionStorage.length),1);a.equal(confirmed,1);
  await page.click('button');a.equal(await page.evaluate(()=>window.result),false);a.equal(submitted,1);
  mode='exact';await page.reload();await page.waitForFunction(()=>window.installed&&window.notices.length);
  a.equal(await page.evaluate(()=>sessionStorage.length),0);
  a.equal(await page.evaluate(()=>window.SVAgendaBootstrapV4.bind(window).pending()),null);
  a.equal(confirmed,2);a.equal(submitted,1);a.deepEqual(errors,[]);a.deepEqual(unexpected,[]);
 }finally{await browser.close();}
});
