'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const app=require('./helpers/active-app').readActiveApp().source;
const nav=fs.readFileSync(require.resolve('../js/modules/navigation-back.js'),'utf8');
function part(start,end,s=app){const i=s.indexOf(start),j=s.indexOf(end,i+1);assert.ok(i>=0&&j>i,start);return s.slice(i,j);}
function fixture(name){
 const frames=[],members=new Map(),content={scrollTop:311,scrollLeft:9,isConnected:true};
 const document=Object.assign(new EventTarget(),{readyState:'loading',hidden:false,scrollingElement:{scrollTop:76,scrollLeft:0,isConnected:true},
  getElementById:id=>members.get(id),querySelector:key=>key==='.content'?content:key==='.page.active'?page:null});
 const page={id:'page-'+name,contains:n=>!!n&&members.get(n.id)===n,querySelector:()=>null,querySelectorAll:()=>[]};
 members.set(page.id,page);
 const w={document,requestAnimationFrame:f=>frames.push(f),fbDB:{},fbAuth:{currentUser:{uid:'one'}},currentUserUid:'one',currentRole:'admin',
  PERMISOS_ROLES:{admin:{indiceRevision:2}},permisoModulo:()=>true,_svHistorialPaginas:[],_svHistorialContexto:null};
 w.window=w;vm.createContext(w);
 vm.runInContext(part('function svCapturarContextoOperacion()', 'function svDetenerEscuchasModulo()')+part('function _svInvalidarHistorialPaginas(', 'function _svVigilarHistorialPaginas()'),w);
 vm.runInContext(nav,w);
 function field(id){const el={id,isConnected:true,tagName:'INPUT',value:'cámara',getClientRects:()=>[1],focus(opts){assert.equal(opts.preventScroll,true);document.activeElement=this;}};members.set(id,el);return el;}
 return {w,page,document,field,content,run(){while(frames.length)frames.shift()();}};
}
for(const [name,id]of Object.entries({ordenes:'oc2-product-search',ordentrabajo:'ot-busq',facturas:'fv-ventas-facturadas-buscar',caja:'caja-movimientos',relevamientos:'rel'})){
 test(name+' vuelve a la posición de documento y lista sin reemplazar el filtro',()=>{
  const {w,page,document,field,content,run}=fixture(name),api=w.SVBackNavigation;
  vm.runInContext(nav,w);assert.equal(w.SVBackNavigation,api);
  const control=field(id);document.activeElement=control;
  api.rememberList(page,'dashboard',false);
  document.activeElement=null;content.scrollTop=content.scrollLeft=document.scrollingElement.scrollTop=0;
  w._svNavegandoAtras=true;api.restoreList(name);w._svNavegandoAtras=false;run();
  assert.equal(document.activeElement,control);assert.equal(control.value,'cámara');
  assert.deepEqual([content.scrollTop,content.scrollLeft,document.scrollingElement.scrollTop],[311,9,76]);
 });
}
for(const change of ['db','actor','permiso','wheel','invalidar'])test('retorno retirado antes del cuadro por '+change,()=>{
 const {w,page,document,field,content,run}=fixture('ordentrabajo');
 const input=field('ot-busq');document.activeElement=input;w.SVBackNavigation.rememberList(page,'dashboard',false);
 document.activeElement=null;content.scrollTop=0;w._svNavegandoAtras=true;w.SVBackNavigation.restoreList('ordentrabajo');
 if(change==='db')w.fbDB={};
 if(change==='actor')w.fbAuth.currentUser={uid:'two'};
 if(change==='permiso')w.PERMISOS_ROLES.admin.indiceRevision++;
 if(change==='wheel')document.dispatchEvent(new Event('wheel'));
 if(change==='invalidar'){w._svInvalidarHistorialPaginas();assert.equal(input.value,'');}
 run();assert.equal(content.scrollTop,0);assert.equal(document.activeElement,null);
});
test('Caja comparte una escucha, retira la anterior al cambiar de base y descarta respuestas tardías',()=>{
 const {w,field}=fixture('caja'),subs=[],balance=field('caja-saldo'),movs=field('caja-movimientos');
 Object.assign(w,{currentUser:'Admin',svPuedeLeerDominio:()=>true,svFechaLocalISO:()=> '2026-12-17',ventasPuedeVerTodas:()=>true,
 fbRef:(db,path)=>({db,path}),fbOnValue(ref,receive){const row={ref,receive,stops:0};subs.push(row);return ()=>row.stops++;}});
 vm.runInContext(part('function _suscribirModuloUnaVez(','function svRetirarVistasTecnicas')+part('function _cajaImporte(','function _cajaCapturarOperacion')+part('function svRetirarCajaVisible()', '// EXPORTAR EXCEL'),w);
 w.fbCargarCaja();w.fbCargarCaja();assert.equal(subs.length,1);
 const snap={val:()=>({user:{apertura:53}})};
 subs[0].receive(snap);assert.match(balance.textContent,/53/);
 w.fbDB={};w.fbCargarCaja();assert.equal(subs.length,2);assert.equal(subs[0].stops,1);
 subs[0].receive(snap);assert.equal(balance.textContent,'');
 subs[1].receive(snap);assert.match(balance.textContent,/53/);
 w._svInvalidarHistorialPaginas();assert.equal(subs[1].stops,1);assert.equal(balance.textContent,'');assert.equal(movs.textContent,'');
});
test('Compras cierra y devuelve foco una sola vez por popstate sin repetir Atrás',()=>{
 const {w,field,document}=fixture('ordenes'),origin=field('oc2-product-search'),modal=field('oc-order-modal');
 modal.style={display:'flex'};w.state={activeOrder:{}};w.orderDetailOrigin=origin;w.orderDetailHistory=true;w.cancellationDialog=null;
 const purchase=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
 vm.runInContext(part('function closeOrderDetail(', 'async function openOrder(',purchase),w);
 assert.equal(w.closeOrderDetail(true),true);assert.equal(w.closeOrderDetail(true),false);
 assert.equal(w.state.activeOrder,null);assert.equal(document.activeElement,origin);assert.equal(modal.style.display,'none');
});
test('Comprobantes ARCA devuelve el foco al cerrar y retira la ficha al cambiar de cuenta',()=>{
 const {w,document,field}=fixture('facturas'),origin=field('fila'),full={},close={};
 document.activeElement=origin;
 let removed=0,navigated=0;
 Object.assign(document,{body:{appendChild(){}},createElement:()=>({style:{},querySelectorAll:()=>[close],querySelector:()=>full,remove(){removed++;}})});
 Object.assign(w,{ventasList:[{fbKey:'V',id:'V-1',cliente:'Persona',total:75,items:[]}],escapeHTML:String,cfPesos:String,svNavegarDirecto:()=>navigated++});
 vm.runInContext(part('function fvAbrirDetalleVentaModal(', 'function fvNumeroNormalizado('),w);
 w.fvAbrirDetalleVentaModal('V');document.activeElement=null;close.onclick();
 assert.equal(document.activeElement,origin);assert.equal(removed,1);
 w.fvAbrirDetalleVentaModal('V');document.activeElement=null;w.fbAuth.currentUser={uid:'two'};
 w._svInvalidarHistorialPaginas();full.onclick();assert.equal(removed,2);assert.equal(navigated,0);assert.equal(document.activeElement,null);
});
test('OT reconstruida recupera la fila por clave exacta y respeta foco posterior',()=>{
 const {w,page,document,field,content,run}=fixture('ordentrabajo');
 const list=field('ot-list-view');list.style={};content.scrollHeight=900;content.clientHeight=200;
 const rows=['01','1'].map(id=>Object.assign(field(id),{dataset:{otReturnKey:id}}));
 document.querySelectorAll=()=>rows;
 Object.assign(w,{_block:()=>{},_hide:()=>{},renderOTTabla:()=>{},CustomEvent,otActualId:'1'});
 vm.runInContext(part('function _svOTListReturnCurrent(', 'var _svAperturaOTToken')+part('function volverListaOT(', 'function volverDesdeDetalleOT('),w);
 w._svRememberOTListReturn('1');content.scrollTop=0;w.volverListaOT();run();
 assert.equal(document.activeElement,rows[1]);assert.equal(content.scrollTop,311);
 w._svRememberOTListReturn('1');content.scrollTop=0;w.volverListaOT();document.activeElement=rows[0];run();
 assert.equal(document.activeElement,rows[0]);assert.equal(content.scrollTop,0);
});
test('cambio de base retira detalle de orden y OT antes de aceptar otra interacción',()=>{
 const {w,field}=fixture('ordenes');let resets=0,clears=0;
 w.SisVentasCompras={reset(){resets++;}};w.otActualId='ot1';
 const modal=field('oc-order-modal'),ot=field('ot-detalle-view');modal.style={display:'flex'};ot.style={display:'block'};
 field('oc-order-modal-body').replaceChildren=()=>clears++;
 w._svInvalidarHistorialPaginas(new Event('sisventas:database-changed'));
 assert.equal(resets,1);assert.equal(clears,1);assert.equal(ot.style.display,'none');assert.equal(modal.style.display,'none');assert.equal(w.otActualId,null);
});
for(const [name,id]of Object.entries({ordenes:'oc2-product-search',ordentrabajo:'ot-busq',facturas:'fv-ventas-facturadas-buscar',caja:'caja-movimientos',relevamientos:'rel'})){
 test('showPage sale y vuelve a '+name+' por el flujo de historial',()=>{
  const {w,page,field,document,content,run}=fixture(name);
  const other=field('page-ayuda'),filter=field(id),names=[page,other],events=[];
  let active=page;
  for(const el of names)el.classList={add(){active=el;},remove(){},contains(){return el===active;}};
  document.querySelectorAll=s=>s==='.page'?names:[];
  document.querySelector=s=>s==='.page.active'?active:s==='.content'?content:null;
  document.activeElement=filter;
  const noop=()=>{};
  Object.assign(w,{isAuthenticated:true,titles:{},_svNavegandoAtras:false,location:{hash:'#/'+name},
   _svGuardarHistorialPaginas:noop,_svCerrarUITransitoriaAlNavegar:noop,_svProgramarDescargaVista:noop,
   sidebarDesktopActivo:()=>true,_svActualizarRuta:id=>{w.location.hash='#/'+id;},svActualizarLecturasPorAccion:noop,
   svActualizarMasUsados:noop,setTimeout,renderDashOrdenes:noop,fbCargarCaja:noop,verOT:noop,_svPrepararVistaModulo:(_id,_ms,fn)=>fn(),_svEsPaginaActiva:id=>'page-'+id===active.id,
   SisVentas:{Access:{resolvePage:page=>({page}),emit:(_,{page})=>events.push(page)}}});
  vm.runInContext(part('function showPage(', 'function notify('),w);
  w.showPage('ayuda');run();assert.equal(active,other);assert.equal(content.scrollTop,0);
  document.activeElement=null;w._svNavegandoAtras=true;w.showPage(name);w._svNavegandoAtras=false;run();
  assert.deepEqual(events,['ayuda',name]);assert.equal(content.scrollTop,311);assert.equal(document.activeElement,filter);
  assert.equal(filter.value,'cámara');
 });
}