'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture}=require('./helpers/startup-screen-fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
const {index}=require('./helpers/active-app').readActiveApp();
const pages=[...new Set([...index.matchAll(/id=["']page-([a-z0-9_-]+)["']/gi)].map(m=>m[1]))];
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function start(page,type,allowed=true){
 const f=fixture({initial:page,heldPermissions:true}),c=f.c,events=[];
 c.location={pathname:'/v4/',search:'?local=1',hash:'#/'+page};
 c.performance={getEntriesByType:()=>type?[{type}]:[]};
 c.history={state:{sisventasPage:page,svPurchaseOrderDetail:'old',extra:1},
 replaceState(state,_,url){events.push(url);this.state=state;c.location.hash=url.slice(url.indexOf('#'));},
 pushState(){assert.fail('No debe agregar una entrada');}};
 c.permisoModulo=id=>id!=='dashboard'||allowed;
 c._svAplicandoRuta=false;c._svNavegandoAtras=false;
 load(c,['_svActualizarRuta','svPrepararRecargaInicio']);
 c.svPrepararRecargaInicio();
 c._svPaginaDesdeRuta=()=>c.location.hash.slice(2);
 c._svAbrirRutaActual=()=>events.push('abrir '+c._svPaginaDesdeRuta());
 c.fbCargarTodo=()=>events.push('datos '+c._svPaginaDesdeRuta());
 c.SVDataReadiness.waitForPage=async()=>({ready:true});
 return {f,c,events};
}
async function run(s,before){
 const p=s.c.svIniciarCargaPantalla();await settle();
 assert.deepEqual(s.events,[]);
 if(before)before(s.c);
 s.f.release();await settle();await p;
}
test('se ejercitan las páginas del índice activo',()=>assert.ok(pages.length>=40));
for(const page of pages.filter(p=>p!=='dashboard'))test('recarga de '+page+' con acceso vuelve al inicio antes de cargar datos',async()=>{
 const s=start(page,'reload');await run(s);
 assert.deepEqual(s.events,['/v4/?local=1#/dashboard','abrir dashboard','datos dashboard']);
 assert.equal(s.c.history.state.sisventasPage,'dashboard');
 assert.equal(s.c.history.state.svPurchaseOrderDetail,undefined);
});
for(const type of ['navigate','back_forward',undefined])test('conserva destino '+type,async()=>{
 const s=start('detalle',type);await run(s);assert.deepEqual(s.events,['abrir detalle','datos detalle']);
});
test('no cambia el destino sin permiso de Dashboard',async()=>{
 const s=start('detalle','reload',false);await run(s);assert.deepEqual(s.events,['abrir detalle','datos detalle']);
});
test('respeta navegación durante la espera de permisos',async()=>{
 const s=start('detalle','reload');await run(s,c=>c.location.hash='#/agenda');assert.deepEqual(s.events,['abrir agenda','datos agenda']);
});
