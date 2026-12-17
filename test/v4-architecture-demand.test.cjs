'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
const src=p=>fs.readFileSync(p,'utf8'),run=(module,c)=>vm.runInNewContext(src('js/modules/'+module+'.js'),c);
function events(obj={}){
 const map=new Map();
 return Object.assign(obj,{addEventListener(n,f){if(!map.has(n))map.set(n,new Set());map.get(n).add(f);},
 removeEventListener(n,f){map.get(n)?.delete(f);},count:n=>map.get(n)?.size||0,
 fire(n,e={}){for(const fn of [...map.get(n)||[]])fn(e);}});
}
test('dashboard: un único divisor, escuchas temporales y cancelación táctil',()=>{
 const values={},divider=events({classList:{add(){},remove(){}}}),w=events({innerWidth:1280});
 let saved='54',installed=false,scheduled=0;
 const row={classList:{add(){}},style:{setProperty:(k,v)=>values[k]=v},getBoundingClientRect:()=>({left:0,width:100}),appendChild(){installed=true;}};
 const d=events({body:{style:{}},readyState:'complete',createElement:()=>divider,getElementById:id=>id==='dash-row2-admin'?row:installed?divider:null});
 run('dashboard-layout',{window:w,document:d,localStorage:{getItem:()=>saved,setItem:(_,v)=>saved=v},setTimeout:fn=>{scheduled++;fn();}});
 for(let n=0;n<30;n++)d.fire('sisventas:page-changed',{detail:{page:'productos'}});
 a.equal(scheduled,0);d.fire('sisventas:page-changed',{detail:{page:'dashboard'}});a.equal(divider.count('mousedown'),1);
 const input=x=>({clientX:x,preventDefault(){}});
 for(const [start,end]of [['mousedown','mouseup'],['touchstart','touchend'],['mousedown','blur'],['touchstart','touchcancel']]){
  divider.fire(start,input(60));a.equal(w.count('mousemove'),1);w.fire('touchmove',input(65));w.fire(end,input(65));
  for(const name of ['touchmove','mousemove','mouseup','touchend','blur','touchcancel'])a.equal(w.count(name),0);
  a.equal(saved,'65');a.equal(values['--sv335-sales-width'],'65.0%');
 }
 w.innerWidth=390;divider.fire('touchstart',input(10));a.equal(w.count('touchmove'),0);
});
test('dashboard: permiso vigente sin lectura de etiquetas y CSS una sola vez',()=>{
 const panel={style:{},dataset:{}},styles={},d=events({readyState:'complete',head:{appendChild:n=>styles[n.id]=n},createElement:()=>({}),getElementById:id=>id==='dash-administrativo-card'?panel:styles[id]});
 let allow=false;
 const w={tienePermiso:k=>k==='dashboard.miActividad'&&allow};
 const c={document:d,window:w,setTimeout:f=>f()};
 run('dashboard-polish',c);a.equal(panel.style.display,'none');allow=true;d.fire('sisventas:role-changed');a.equal(panel.style.display,'');
 run('dashboard-ot-layout',c);a.equal(d.count('DOMContentLoaded'),0);a.equal(Object.keys(styles).length,1);
 a.equal(styles['sv333-dashboard-css'].textContent.match(/line-height:1\.18/g).length,1);
});
test('dashboard proyectado: un arranque y ningún recorrido de ventas heredadas',()=>{
 const tasks=[],nodes={},split={dataset:{}},card={querySelector:k=>k==='.dash-ventas-split'?split:null};
 const d=events({readyState:'loading',head:{appendChild(){}},createElement:()=>({}),querySelector:q=>q.endsWith('first-child')?card:split,querySelectorAll:()=>[],getElementById:id=>id==='dash-agenda-card'?null:(nodes[id]??={})});
 const w={SVCommercialPagesHost:{financialState:()=>({days:{}})},obtenerVentasActivasSisVentas(){throw Error('legacy');}};
 run('sales-dashboard',{window:w,document:d,setTimeout:f=>tasks.push(f)});
 d.fire('DOMContentLoaded');a.equal(tasks.length,1);tasks.shift()();a(nodes['dash-q-semana-332'].innerHTML);
 d.fire('sisventas:dashboard-evolution-rendered',{detail:{ventas:[]}});tasks.shift()();a.equal(tasks.length,0);
});
test('estadísticas: consumir sólo la proyección vigente y no programar al entrar en otra página',()=>{
 const nodes={},queue=[],d=events({hidden:false,getElementById:id=>id==='page-estadisticas'?{classList:{contains:()=>true}}:(nodes[id]??={style:{}})});
 let calls=0,ready=true;
 const w={get ventasList(){throw Error('legacy');},SVCommercialReportHost:{current(){calls++;return ready?{meta:{days:{}}}:null;}}};
 run('executive-charts',{window:w,document:d,setTimeout:f=>queue.push(f)});
 d.fire('sisventas:page-changed',{detail:{page:'clientes'}});a.equal(queue.length,0);
 w.renderStatsGraficos334();a.equal(calls,1);a.match(nodes['sv334-est-daily-total'].textContent,/Semana/);
 ready=false;w.renderStatsGraficos334();a.equal(calls,2);
});
for(const [page,name] of [['reportes','renderReportes'],['estadisticas','renderEstadisticas'],['rentabilidad','calcRentabilidad']]){
 test(page+' usa una entrada por evento y mantiene el caso sin host',async t=>{
  const {fixture}=require('./helpers/report-publication-dom-fixture.cjs'),f=await fixture(),r=f.r;
  t.after(()=>r.SVCommercialReportHost?.reset());r.location.hash='#/'+page;
  let rendered=0,timers=0;const original=r[name];r[name]=()=>{rendered++;return original();};
  const lines=functionSource('showPage').split('\n').filter(x=>x.includes('var informePorEvento')||x.includes("if (id === '"+page+"')")||x.includes("if (id === '"+page+"' && !informePorEvento"));
  r.SisVentas={Access:{emit:n=>f.event('sisventas:'+n)}};
  const entry=()=>vm.runInNewContext(lines.join('\n'),{window:r,id:page,fbCargarGastos(){},setTimeout:()=>timers++});
  entry();r.SisVentas.Access.emit('page-changed');await f.settle(()=>rendered===1);a.equal(timers,0);
  r.SVCommercialReportHost.reset();r.SVCommercialReportHost=null;entry();a.equal(timers,1);
 });
}
test('tablero: un paso de gastos conserva mes actual fuera del año elegido',()=>{
 let reads=0;const nodes={},gastosData=Array.from({length:120},(_,i)=>({get fecha(){reads++;return i%2?'2026-09-05':'2025-01-01';},monto:2}));
 const ctx={document:{getElementById:id=>nodes[id]??={value:id==='tab-anio-sel'?'2025':''}},ventasList:[],gastosData,svMesLocalISO:()=>'2026-09',otData:[],escapeHTML:String};
 vm.runInNewContext(functionSource('renderTablero')+';renderTablero()',ctx);
 a.equal(reads,120);a.equal(nodes['tab-gastos-sub'].textContent,'60 gastos este mes');a.match(nodes['tab-chart'].innerHTML,/Gastos: \$120/);
});
test('informes: excluye estados antes de buscar y respeta coincidencia sin mayúsculas',()=>{
 const nodes={'informes-tbody':{},'inf-search':{value:'DÉMO'},'inf-filtro-estado':{value:'enviado'}};
 const ctx={document:{getElementById:k=>nodes[k]},escapeHTML:String,nombreClienteVigente:r=>r.cliente,informesData:[{estado:'borrador',get numero(){throw Error('excluded');}},{estado:'enviado',cliente:'Démo',numero:'N1',fbKey:'i'}]};
 vm.runInNewContext(functionSource('renderTablaInformes')+';renderTablaInformes()',ctx);a.match(nodes['informes-tbody'].innerHTML,/N1/);
});
test('estadísticas con proyección obligatoria y host faltante no toca la colección global',()=>{
 const w={get ventasList(){throw Error('legacy');}};
 run('executive-charts',{window:w,APP_CONFIG:{READ_MODELS_REQUIRED:true},document:events({getElementById(){throw Error('render');}})});
 w.renderStatsGraficos334();
});
test('HTML y precarga únicos, sin el adaptador anterior de resumen ni el capturador de rol',()=>{
 const html=src('index.html'),sw=src('sw.js'),app=src('js/app.v4.0.0.js');
 a.match(app,/READ_MODELS_REQUIRED:\s*true/);
 const files=['dashboard-polish','dashboard-ot-layout','dashboard-layout','executive-charts','commercial-report-host.v1','sales-dashboard','refactor-health'];
 for(const name of files){
  const p='./js/modules/'+name+'.js';
  a.equal(html.split(p).length,2);const url=p+html.split(p)[1].split('"')[0];a.equal(sw.split(url).length,2);
 }
 a.doesNotMatch(src('js/modules/refactor-health.js'),/aplicarReportesReales/);
 a.doesNotMatch(src('js/modules/dashboard-polish.js'),/rolActual|esAdmin/);
 a.doesNotMatch(src('js/modules/sales-dashboard.js'),/_renderDash332/);
 a.match(html,/id="dash-row2-admin"[\s\S]*?<div class="card no-tecnico"[\s\S]*?<div class="card"[^>]*>[\s\S]*?<table[^>]*>[\s\S]*?<tbody id="dash-ot-pendientes"/);
 a.match(src('js/modules/dashboard-ot-layout.js'),/#dash-row2-admin > \.card:nth-child\(2\) table td\{[^}]*line-height:1\.18!important/);
});
for(const switched of [false,true])test('progreso de proceso puntual con cambio de base '+switched,async()=>{
 const app=functionSource('_svCargaOperacion_ejecutarActualizadorMasivoBiosegur');
 const start=app.indexOf('var progresoRef = window.fbRef'),end=app.indexOf('if (errorProgreso ||',start);
 const stop=app.match(/if \(typeof cancelarProgreso === 'function'\) cancelarProgreso\(\);/)[0];
 a(start>0&&end>start);
 let listens=0,closes=0,pct=0;
 const db={},w={fbDB:db,tienePermiso:action=>action==='actualizador.consultar',fbRef:(database,p)=>{a.equal(database,db);a.equal(p,'sisventas/procesos/cotizador/ficticio');return p;},
 fbOnValue(p,next){listens++;queueMicrotask(()=>{if(switched)w.fbDB={};next({val:()=>({total:4,procesados:1})});});return ()=>closes++;}};
 const task=vm.runInNewContext('(async()=>{try{'+app.slice(app.indexOf('function autorizado()'),app.indexOf('  if (!autorizado())'))+app.slice(start,end)+'}finally{'+stop+'}})()',
 {window:w,jobId:'ficticio',dbInicio:db,modal:{},setTimeout:()=>1,clearTimeout(){},activo:true,errorProgreso:false,
 vigente:()=>true,estado:{},productoActualEl:null,procesadosServidor:0,procesadosEl:null,enCursoEl:null,tiempoEl:null,
 actualizarProgresoVisual:v=>pct=v});
 if(switched)await a.rejects(task,/seguimiento/);else await task;
 a.equal(listens,1);a.equal(closes,1);a.equal(pct,switched?0:25);
});
