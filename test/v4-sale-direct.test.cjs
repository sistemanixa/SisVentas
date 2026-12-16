'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app.js').readActiveApp();
function fixture(){
 let page='dashboard',writes=0,reads=0,dialogs=0,pos=0;
 const q=[],entries=[{url:'#/dashboard'}],location={pathname:'/',search:'',hash:'#/dashboard'};
 const history={get state(){return entries[pos].state;},pushState(state,_,url){entries.splice(++pos);entries.push({state,url});location.hash=url.slice(url.indexOf('#'));},
 replaceState(state,_,url){entries[pos]={state,url};location.hash=url.slice(url.indexOf('#'));},go(n){q.push(n);},back(){this.go(-1);}};
 const events={},dv={style:{display:'none'}},note={value:'sin editar',id:'venta-obs'};
 const app={options:{databaseURL:'https://fixture.invalid'}};
 const c={location,history,fbDB:{app},fbApp:app,currentUserUid:'u',fbAuth:{currentUser:{uid:'u'},app},currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:4}},
 isAuthenticated:true,sessionStorage:{removeItem(){},setItem(){}},_svEjecutandoRetornoLocal:false,
 document:{readyState:'loading',addEventListener:(name,fn)=>(events[name]??=[]).push(fn),
 getElementById:id=>id==='venta-detalle-view'?dv:id.startsWith('page-')?{classList:{contains:()=>id==='page-'+page}}:null,
 querySelectorAll:s=>s.includes('#page-venta')?[note]:[],querySelector:s=>s==='.page.active'?{id:'page-'+page,querySelectorAll:()=>[]}:null},
 _svElementoVisible:n=>!!n,requestAnimationFrame:f=>f(),permisoModulo:()=>true,restaurarRevisionProductoDesdeVenta(){},
 ventasList:[{fbKey:'k',id:'v1'}],notify(){},ventaEstaAnulada:()=>false,puedeEditarVentaPermiso:()=>true,
 cargarRegistroVentaEnEditor(v){c._ventaEditandoFbKey=v.fbKey;},
 svConfirm:async()=>{dialogs++;return false;},guardarVenta(){writes++;},confirmarVenta(){writes++;},
 verDetalleVenta(id){reads++;c._ventaDetActualId=id;c.SVSaleReturnV4.detail(c.ventasList[0]);dv.style.display='block';},
 active:()=>page,render:id=>{page=id;},emit:id=>{for(const fn of events['sisventas:page-changed']||[])fn({detail:{page:id}});}};
 c.window=c;
 const names='svCapturarContextoOperacion _svPaginaDesdeRuta _svActualizarRuta _svAbrirRutaActual _svEsPaginaActiva svNavegarDirecto volverAtrasSisVentas volverListaVentas abrirVentaDesdeHistorialCliente abrirEditorVenta _svCrearRetornoVenta';
 vm.runInNewContext([source.slice(source.indexOf('var _svHistorialPaginas = []'),source.indexOf('function _svRestaurarHistorialPaginas(')),
 'function showPage(id){var paginaActualId=active();\n'+source.slice(source.indexOf('  if (!_svNavegandoAtras && paginaActualId'),source.indexOf("  if (id === 'cobranzas' && el)"))+'render(id);_svActualizarRuta(id,false);emit(id);}',
 ...names.split(' ').map(functionSource),fs.readFileSync('js/modules/navigation-back.js','utf8'),'window.SVSaleReturnV4=_svCrearRetornoVenta();'].join('\n'),c);
 c.showPage('historialcliente');c.abrirVentaDesdeHistorialCliente('v1');a.equal(page,'detalle');
 function drain(){while(q.length){pos+=q.shift();location.hash=entries[pos].url.split('/#').pop();if(!location.hash.startsWith('#'))location.hash='#'+location.hash;c._svAbrirRutaActual();}}
 return {c,history,note,drain,events,report(){a.equal(writes,0);a.equal(reads,1);return {page,origin:c._ventaDesdeHistorialOrigen,stack:[...c._svHistorialPaginas],dialogs,writes,reads};}};
}
test('cruce cliente, venta, otro módulo no debe heredar origen',()=>{
 const f=fixture();f.c.showPage('productos');const r=f.report();a.equal(r.page,'productos');a.ok(!r.origin);
});
test('retorno local debe consumir detalle sin reinsertarlo',()=>{
 const f=fixture();f.c.volverListaVentas();f.drain();const r=f.report();a.equal(r.page,'historialcliente');a.deepEqual(r.stack,['dashboard']);
});
test('Atrás nativo no debe dejar el origen de una venta anterior',()=>{
 const f=fixture();f.history.back();f.drain();const r=f.report();a.equal(r.page,'historialcliente');a.ok(!r.origin);
});
test('edición desde historial requiere consentimiento al salir',async()=>{
 const f=fixture();f.c.abrirEditorVenta('k',{});f.note.value='cambios';f.c.volverAtrasSisVentas();await new Promise(resolve=>setImmediate(resolve));f.drain();const r=f.report();a.equal(r.dialogs,1);a.equal(r.page,'venta');
});
test('retiro de identidad debe borrar también el origen directo',()=>{
 const f=fixture();f.c.currentUserUid='otro';for(const fn of f.events['sisventas:session-changed'])fn();const r=f.report();a.deepEqual(r.stack,[]);a.ok(!r.origin);
});

const tick=()=>new Promise(resolve=>setImmediate(resolve));
for (const native of [false,true]) test('editor → detalle → cliente sin repetir apertura, nativo='+native,async()=>{
 const f=fixture();
 f.c.abrirEditorVenta('k',{});
 f.note.value='revisión';
 f.c.svConfirm=async()=>true;
 if(native){f.history.back();f.drain();}else f.c.volverAtrasSisVentas();
 await tick();f.drain();
 const first=f.report();
 a.equal(first.page,'detalle');a.equal(first.origin,'historialcliente');
 a.deepEqual(first.stack,['dashboard','historialcliente']);
 if(native)f.history.back();else f.c.volverListaVentas();
 f.drain();
 const second=f.report();
 a.equal(second.page,'historialcliente');a.ok(!second.origin);a.deepEqual(second.stack,['dashboard']);
});
for(const [event,change] of Object.entries({
 'session-changed':c=>{c.currentUserUid='otro';c.fbAuth.currentUser={uid:'otro'};},
 'database-changed':c=>{c.fbDB={app:{options:{databaseURL:'https://otra.invalid'}}};},
 'role-changed':c=>{c.currentRole='otro';}
}))test('respuesta tardía no consume historial nuevo '+event,async()=>{
 const f=fixture();let accept;
 f.c.svConfirm=()=>new Promise(resolve=>{accept=resolve;});
 f.c.abrirEditorVenta('k',{});f.note.value='temporal';f.c.volverAtrasSisVentas();
 a.equal(typeof accept,'function');change(f.c);
 for(const fn of f.events['sisventas:'+event])fn();
 f.c._svHistorialPaginas.push('productos','clientes');
 accept(true);await tick();f.drain();
 const r=f.report();a.deepEqual(r.stack,['productos','clientes']);a.ok(!r.origin);
});
test('sin vecino nativo conocido consume una sola entrada propia',()=>{
 const f=fixture();f.c.SVBackNavigation.invalidate();
 f.c.volverListaVentas();f.drain();
 const r=f.report();a.equal(r.page,'historialcliente');a.deepEqual(r.stack,['dashboard']);a.ok(!r.origin);
});
