'use strict';
const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r\n','\n'),app=read('js/app.v4.0.0.js');
function load(name,c){const start=app.indexOf('function '+name+'(');a.ok(start>=0);vm.runInNewContext(app.slice(start,app.indexOf('\n}',start)+2),c)}
test('one entry per script in HTML and matching offline version',()=>{
 const html=read('index.html'),offline=read('sw.js');
 for(const path of ['js/app.v4.0.0.js','js/core/v4/session.js','js/core/user-directory.js','js/modules/configuration-mobile.js','js/modules/employee-resources-integration.js']){
 const entries=[...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m=>m[1]).filter(x=>x.split('?')[0]==='./'+path);
 a.equal(entries.length,1,path);a.equal(offline.split("'"+entries[0]+"'").length,2,path);
 }
 a.doesNotMatch(app,/LOGIN_USUARIOS|_buscarCtaempMovimientoPorLegacyKey|sincronizarMedioPagoCuentaEmpleado/);
});
test('configuration burst retains early and late pass only',()=>{
 const jobs=new Map(),handlers={};let id=0,refresh=0;
 const window={showCfgTab:()=>42,addEventListener(){},SisVentas:{initResizableTables(){refresh++}}};
 const document={addEventListener:(k,f)=>handlers[k]=f,getElementById:k=>k==='sv-mobile-ux-331-css'?{}:null};
 vm.runInNewContext(read('js/modules/configuration-mobile.js'),{window,document,setTimeout:(f,ms)=>{jobs.set(++id,{f,ms});return id},clearTimeout:k=>jobs.delete(k)});
 jobs.clear();for(let i=0;i<5;i++){a.equal(window.showCfgTab(),42);handlers.click({target:{closest:()=>true}})}
 a.deepEqual([...jobs.values()].map(j=>j.ms),[80,320]);for(const j of jobs.values())j.f();a.equal(refresh,2);
});
for(const mode of ['empty','full','error'])for(const visible of [false,true])test('employee and vacation '+mode+' '+visible,()=>{
 const log=[];let next,fail;
 const c={window:{fbDB:{}},console:{error(){}},svPuedeLeerDominio:()=>true,svEscucharDirectorioEmpleados:(n,e)=>{next=n;fail=e},document:{getElementById:k=>k==='page-vacaciones'?{classList:{contains:()=>visible}}:null}};
 for(const k of ['renderTablaEmpleados','actualizarCargosEmpleadosTooltip','renderAvisoProximasVacaciones','renderAvisoAumentoValorHora','svActualizarCuentaTrasDatos','renderTablaVacaciones'])c[k]=()=>log.push(k);
 load('fbCargarEmpleados',c);c.fbCargarEmpleados();if(mode==='error')fail(Error('fixture'));else next({val:()=>mode==='full'?{e:{nombre:'Ficticio'}}:null});
 a.equal(log.filter(k=>k==='renderTablaVacaciones').length,Number(visible));a.equal(log.at(-1),'svActualizarCuentaTrasDatos');a.equal(new Set(log).size,log.length);
 a.equal(log.length,(mode==='error'?2:5)+Number(visible));
});
test('late users callback ignored, no redundant login projection',()=>{
 let next,paint=0;const c={window:{fbDB:{},SVUserDirectory:{enabled:true,start:f=>next=f}},currentUserUid:'u',renderTablaUsuarios:()=>paint++,svActualizarCuentaTrasDatos(){}};
 load('fbCargarUsuarios',c);c.fbCargarUsuarios();next({val:()=>({one:{nombre:'Demo'}})});a.equal(c.window.usuariosData[0].fbKey,'one');a.equal(paint,1);a.ok(!('LOGIN_USUARIOS' in c.window));
 c.currentUserUid='v';next({val:()=>a.fail('late')});a.equal(paint,1);
});
test('logout and stale release detach each subscription and cancel readiness once',()=>{
 const document=new EventTarget();let open=0,cancel=0;
 const window={navigator:{onLine:false},fbAuth:{currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',fbDB:{},fbRef:(_,k)=>k,fbOnValue(){open++;return ()=>open--},SVDataReadiness:{beginSource:()=>({cancel(){cancel++}})}};
 vm.runInNewContext(read('js/core/user-directory.js'),{window,document});
 const d=window.SVUserDirectory,first=d.start(()=>{}),second=d.start(()=>{});first();a.equal(open,2);a.equal(cancel,1);
 document.dispatchEvent(new Event('sisventas:session-ended'));second();a.equal(open,0);a.equal(cancel,2);
});
test('single stylesheet references match offline assets',()=>{
 const html=read('index.html'),sw=read('sw.js');
 for(const file of ['employee-clothing','user-access']){
 const href='./css/'+file+'.css';
 const hits=[...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map(m=>m[1]).filter(x=>x.split('?')[0]===href);
 a.equal(hits.length,1);a.equal(sw.split("'"+hits[0]+"'").length,2);
 }
});
