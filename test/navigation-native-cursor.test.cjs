'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const app=fs.readFileSync('js/app.v4.0.0.js','utf8');
function section(first,last){
 const i=app.indexOf(first),j=app.indexOf(last,i);
 a.ok(i>=0&&j>i);return app.slice(i,j);
}
function fixture(){
 const location={pathname:'/app',search:'?fixture',hash:'#/dashboard'};
 const routes=['dashboard','productos','ordenes','clientes'];
 let active='dashboard',pos=0,veto=false,children=[];
 const visits=[],events={},q=[],entries=[{state:{seed:true},url:'/app?fixture#/dashboard'}],moves=[];
 const history={get state(){return entries[pos].state},replaceState(state,_,url){entries[pos]={state,url};location.hash=url.slice(url.indexOf('#'))},
 pushState(state,_,url){entries.splice(++pos);entries.push({state,url});location.hash=url.slice(url.indexOf('#'))},
 go(delta){moves.push(delta);q.push(delta)},back(){this.go(-1)}};
 // El controlador de Escape y la cancelación de posición escuchan la misma tecla.
 const keys=new EventTarget();
 const doc={readyState:'loading',addEventListener(name,fn,options){
  if(name==='keydown')keys.addEventListener(name,fn,options);
  else events[name]=fn;
 },
 getElementById:id=>routes.some(p=>id==='page-'+p)?{}:null,querySelectorAll:()=>[],
 querySelector:s=>s==='.page.active'?{id:'page-'+active,querySelectorAll:()=>children}:null};
 const c={location,history,document:doc,requestAnimationFrame:fn=>fn(),addEventListener:(name,fn)=>events[name]=fn,
  _svHistorialPaginas:[],_svGuardarHistorialPaginas(){},_svEjecutandoRetornoLocal:false,_svAplicandoRuta:false,_svNavegandoAtras:false,
  currentUserUid:'fake',currentRole:'admin',fbAuth:{currentUser:{}},fbDB:{},isAuthenticated:true,permisoModulo:()=>true,
  _svElementoVisible:x=>!!x,active:()=>active,canLeave:()=>!veto,render:id=>{active=id;visits.push(id)}};
 c.window=c;
 const show="function showPage(id){if(!canLeave())return;var paginaActualId=active();\n"+
   section('  if (!_svNavegandoAtras && paginaActualId','  if (id === \'cobranzas\' && el)')+
   "render(id);_svActualizarRuta(id,!window.location.hash);}";
 const esc=app.indexOf("document.addEventListener('keydown'",app.indexOf('function volverAtrasSisVentas()'));
 vm.runInNewContext([...'svCapturarContextoOperacion _svPaginaDesdeRuta _svActualizarRuta _svAbrirRutaActual volverAtrasSisVentas'.split(' ').map(functionSource),show,
   section("window.addEventListener('popstate', _svAbrirRutaActual);","window.addEventListener('hashchange', _svAbrirRutaActual);")+"window.addEventListener('hashchange', _svAbrirRutaActual);",
   app.slice(esc,app.indexOf('}, true);',esc)+9),fs.readFileSync('js/modules/navigation-back.js','utf8')].join('\n'),c);
 function step(){
  a.ok(q.length);pos+=q.shift();a.ok(entries[pos]);location.hash=entries[pos].url.split('?fixture')[1];
  events.popstate({state:history.state});events.hashchange({});
 }
 function key(repeat=false,value='Escape'){
  const event=Object.assign(new Event('keydown',{cancelable:true}),{key:value,repeat});
  keys.dispatchEvent(event);
  return event.defaultPrevented;
 }
 c.showPage('productos');c.showPage('ordenes');
 return {c,location,visits,entries,moves,q,step,key,children,back:c.volverAtrasSisVentas,history,veto:v=>veto=v,active:()=>active};
}
test('Escape consume el retorno una vez y conserva las demás teclas',()=>{
 const f=fixture();
 a.equal(f.key(false,'Tab'),false);a.equal(f.q.length,0);
 a.equal(f.key(true),false);a.equal(f.q.length,0);
 a.equal(f.key(),true);a.equal(f.q.length,1);
 f.step();a.equal(f.active(),'productos');a.equal(f.q.length,0);
});
for(const action of ['esc','arrow','native'])test('one native traversal '+action,()=>{
 const f=fixture();if(action==='esc')f.key();else if(action==='arrow')f.back();else f.history.back();
 f.step();a.equal(f.active(),'productos');a.deepEqual(f.c._svHistorialPaginas,['dashboard']);a.equal(f.entries.length,3);
 a.deepEqual(f.visits,['productos','ordenes','productos']);a.deepEqual(f.moves,[-1]);
 f.history.back();f.step();a.equal(f.active(),'dashboard');a.equal(f.entries[0].state.seed,true);
 f.history.go(1);f.step();a.deepEqual(f.c._svHistorialPaginas,['dashboard']);a.equal(f.active(),'productos');
});
test('busy and key repeat cannot spend the next entry',()=>{
 const f=fixture();f.key();f.back();f.key(true);a.equal(f.q.length,1);f.step();f.key(true);a.equal(f.q.length,0);
});
for(const native of [false,true])test('veto retains editor and parent then accepts '+native,()=>{
 const f=fixture();f.veto(true);if(native)f.history.back();else f.back();f.step();f.step();
 a.deepEqual(f.moves,[-1,1]);a.equal(f.location.hash,'#/ordenes');a.deepEqual(f.visits,['productos','ordenes']);
 a.deepEqual(f.c._svHistorialPaginas,['dashboard','productos']);f.veto(false);f.back();f.step();a.equal(f.active(),'productos');
});
test('repeated visits stay distinct across direction changes',()=>{
 const f=fixture();f.c.showPage('productos');f.c.showPage('clientes');
 for(const dest of ['productos','ordenes','productos','dashboard']){f.back();f.step();a.equal(f.active(),dest)}
});
test('local owner first',()=>{
 const f=fixture();let closed=0;f.children.push({textContent:'Volver',click(){closed++}});f.key();a.equal(closed,1);a.equal(f.moves.length,0);
});
for(const prop of ['fbDB','currentUserUid','currentRole','_svOperacionesSesionEpoch','hook'])test('retired pop '+prop,()=>{
 const f=fixture();f.back();if(prop==='hook')f.c.SVBackNavigation.invalidate();else f.c[prop]='changed';
 f.c._svHistorialPaginas.length=0;f.step();a.equal(f.active(),'ordenes');a.equal(f.c._svHistorialPaginas.length,0);
});
test('unknown parent uses replace, never leaves the document',()=>{
 const f=fixture();f.c.SVBackNavigation.invalidate();f.c._svHistorialPaginas.splice(0,2,'clientes');f.back();
 a.equal(f.active(),'clientes');a.equal(f.location.hash,'#/clientes');a.equal(f.entries.length,3);a.equal(f.moves.length,0);
});
for(const native of [true,false])test('async editor guard, veto then accept '+native,async()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let done,calls=0;
 const off=nav.guard(({from,to})=>{calls++;a.equal(from,'ordenes');a.equal(to,'productos');return new Promise(r=>done=r)});
 const press=()=>{if(native){f.history.back();f.step()}else f.key()};
 press();f.back();a.equal(calls,1);done(false);await new Promise(setImmediate);
 if(native)f.step();
 a.equal(f.active(),'ordenes');a.equal(f.location.hash,'#/ordenes');a.equal(f.entries.length,3);
 a.deepEqual(f.c._svHistorialPaginas,['dashboard','productos']);
 press();done(true);await new Promise(setImmediate);if(!native)f.step();
 a.equal(calls,2);a.equal(f.active(),'productos');a.equal(f.entries.length,3);off();
});
test('retiring session during prompt does not dispatch',async()=>{
 const f=fixture();let accept;
 f.c.SVBackNavigation.guard(()=>new Promise(r=>accept=r));f.key();
 f.c.SVBackNavigation.invalidate();accept(true);await new Promise(setImmediate);
 a.equal(f.moves.length,0);a.equal(f.active(),'ordenes');
});
test('guard rejection cannot leave or block future gestures',async()=>{
 const f=fixture();const off=f.c.SVBackNavigation.guard(()=>Promise.reject(Error('cancel')));
 f.key();await new Promise(setImmediate);a.equal(f.moves.length,0);off();f.back();f.step();a.equal(f.active(),'productos');
});

for(const mode of ['esc','arrow','native'])test('Productos consumes only an open menu '+mode,()=>{
 const f=fixture();f.back();f.step();
 let open=true,focus=0;
 const trigger={setAttribute(k,v){a.equal(k,'aria-expanded');a.equal(v,'false')},focus(opt){a.ok(opt.preventScroll);focus++}};
 const menu={classList:{contains:k=>open&&k==='abierto',remove(){open=false}},parentElement:{querySelector:()=>trigger}};
 const get=f.c.document.getElementById;
 f.c.document.getElementById=id=>id==='prod-list-view'?{querySelectorAll:()=>[menu]}:get(id);
 f.c._prodMenuVigente=()=>true;
 vm.runInNewContext(functionSource('cerrarAccionesProducto'),f.c);
 if(mode==='native'){f.history.back();f.step();f.step()}else if(mode==='esc')f.key();else f.back();
 a.equal(open,false);a.equal(focus,1);a.equal(f.active(),'productos');a.equal(f.location.hash,'#/productos');
 a.deepEqual(f.c._svHistorialPaginas,['dashboard']);a.equal(f.q.length,0);
 f.back();f.step();a.equal(f.active(),'dashboard');a.equal(f.entries.length,3);
});
test('second native traversal during confirmation retires stale answer',async()=>{
 const f=fixture();let accept;
 f.c.SVBackNavigation.guard(()=>new Promise(r=>accept=r));
 f.history.back();f.step();f.history.back();f.step();f.step();
 accept(true);await new Promise(setImmediate);
 a.equal(f.active(),'ordenes');a.equal(f.location.hash,'#/ordenes');a.deepEqual(f.moves,[-1,-1,2]);
 a.equal(f.c.SVBackNavigation.busy(),false);
});
for(const action of ['native','esc','arrow'])test('internal levels consume once '+action,async()=>{
 const f=fixture(),nav=f.c.SVBackNavigation,log=[];
 const parent=nav.guard(()=>{throw Error('page guard should not run')});
 const release=nav.registerLevel({back(){log.push('detail');return true}});
 let reply;
 nav.registerLevel({canLeave:()=>new Promise(r=>reply=r),back(){log.push('editor');return true}});
 const press=()=>{
  if(action==='native'){f.history.back();f.step();a.equal(nav.busy(),true);f.key();f.step()}
  else if(action==='esc')f.key();else f.back();
 };
 press();f.key();f.back();reply(false);await new Promise(setImmediate);
 a.deepEqual(log,[]);a.equal(f.location.hash,'#/ordenes');a.equal(nav.busy(),false);
 press();reply(true);await new Promise(setImmediate);a.deepEqual(log,['editor']);
 press();a.deepEqual(log,['editor','detail']);release();parent();
 a.deepEqual(f.c._svHistorialPaginas,['dashboard','productos']);a.equal(f.entries.length,3);
 a.deepEqual(f.visits,['productos','ordenes']);a.equal(f.q.length,0);
 f.back();f.step();a.equal(f.active(),'productos');
});
for(const race of ['release','replacement','session','db','native','route'])test('late internal approval ignored '+race,async()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let accept,calls=0;
 const release=nav.registerLevel({canLeave:()=>new Promise(r=>accept=r),back(){calls++;return true}});
 f.key();
 if(race==='release')release();
 if(race==='replacement'){nav.registerLevel({back(){calls+=2;return true}});release()}
 if(race==='session')nav.invalidate();
 if(race==='db')f.c.fbDB={};
 if(race==='native'){f.history.back();f.step();f.step()}
 if(race==='route')f.c.showPage('clientes');
 accept(true);await new Promise(setImmediate);
 a.equal(calls,0);a.equal(nav.busy(),false);a.equal(f.q.length,0);
 a.equal(f.location.hash,race==='route'?'#/clientes':'#/ordenes');
 if(race==='replacement'){f.key();a.equal(calls,2)}
});
test('failed approval or refused close keeps internal level without bubbling',async()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let count=0,calls=0;
 nav.registerLevel({canLeave(){if(++count===1)throw Error('cancel');return count===2?Promise.reject(Error()):true},
 back(){calls++;f.key();return calls===2}});
 f.key();f.back();await new Promise(setImmediate);
 f.key();f.back();a.equal(calls,2);a.equal(f.q.length,0);a.equal(nav.busy(),false);
 f.key();f.step();a.equal(f.active(),'productos');
});
test('release during native compensation never closes replacement',()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let calls=0;
 const release=nav.registerLevel({back(){calls++;return true}});
 f.history.back();f.step();release();nav.registerLevel({back(){calls++;return true}});f.step();
 a.equal(calls,0);a.equal(nav.busy(),false);a.equal(f.location.hash,'#/ordenes');
});
test('transient replacement retires older confirmation even when already released',async()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let accept,calls=0;
 nav.registerLevel({canLeave:()=>new Promise(r=>accept=r),back(){calls++;return true}});
 f.key();nav.registerLevel({back:()=>true})();accept(true);await new Promise(setImmediate);
 a.equal(calls,0);a.equal(nav.busy(),false);a.equal(f.q.length,0);
});
test('registering a detail during close does not resurrect the old editor',()=>{
 const f=fixture(),nav=f.c.SVBackNavigation;let closes=0;
 nav.registerLevel({back(){closes++;nav.registerLevel({back(){closes++;return true}});return true}});
 f.key();f.key();a.equal(f.q.length,0);f.key();f.step();
 a.equal(f.active(),'productos');a.equal(closes,2);
});
