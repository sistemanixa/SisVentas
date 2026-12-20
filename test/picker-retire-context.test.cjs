'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const Model=require('../js/core/operational-read-model');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
const app=require('./helpers/active-app').readActiveApp().source;
for(const event of ['permissions-changed','database-changed','session-changed','session-ended','role-changed','page-changed'])for(const page of ['venta','presupuesto'])for(const advanced of [false,true]){
 test(event+' '+page+' refresca sólo saldo · '+(advanced?'avanzada':'rápida'),()=>{
  let visible=true,reads=0,events=0;
  const subscriptions={},nodes={},p={fbKey:'p',codigo:'ABC',nombre:'Ensayo'};
  const node=id=>nodes[id]??={id,style:{},classList:{contains:key=>key==='active'&&id==='page-'+page},isConnected:true,getClientRects:()=>visible?[{}]:[],querySelectorAll:()=>[]};
  const input={value:'ABC',selectionStart:2},qty={value:'4'},price={value:'187,25',dataset:{raw:'187.25'}},indicator={};
  const row={dataset:{productoFbKey:'p'},querySelector:key=>({'.qty':qty,'.price':price,'.prod-sel-cod':{textContent:'ABC'},'.stock-ind':indicator})[key]};
  const body=node(page==='venta'?'det-body':'pp-body');body.querySelectorAll=()=>[row];row.closest=q=>q==='#'+body.id?body:null;
  let onVisible;const doc={activeElement:input,addEventListener(name,callback){if(name==='visibilitychange')onVisible=callback;},getElementById:node,querySelectorAll:q=>q==='#det-body tr'&&page==='venta'?[row]:[]};
  const r={document:doc,console,setTimeout,clearTimeout,URL,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbRef:(_,path)=>path,fbOnValue:(path,fn)=>{reads++;subscriptions[path]=fn;return ()=>{}},permisoModulo:()=>true,svPuedeLeerDominio:()=>true,svCapturarContextoOperacion:()=>()=>true,SVOperationalReadModel:Model,SVInventoryBalanceConsumers:require('../js/core/inventory-balance-consumers.v1'),prodData:{p},stockData:{},getComputedStyle:()=>({}),esProductoManoDeObra:()=>false,escapeHTML:String,productoEstaActivo:()=>true,imagenProductoItemHTML:()=>'',precioVentaCanonicoProducto:()=>({precioARS:100}),estadoVigenciaPrecioProducto:()=>({vigente:true}),_prodNormalizarBusqueda:String,_prodCoincideBusqueda:()=>true,_prodDropTR:row,_busqAvanzTR:row,_svManualClassicContext:null};
  r.window=r;vm.createContext(r);vm.runInContext(source,r);
  for(const name of ['stockOperativoProducto','refrescarStockOperativoCatalogo','_svElementoVisible','stockBadgeHTML','actualizarResumenStock','renderBusqAvanz','_renderDropGlobal'])vm.runInContext(functionSource(name),r);
  r.SisVentasCompras.start();
  const deliver=(general,extra={stockFlowRevision:general})=>subscriptions[Model.index+'/inventario_operativo']({val:()=>({_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},p:{codigo:'ABC',_svReadRevision:general,general,enCompra:general===2?3:0,...extra}})});
  deliver(2);
  const list=node(advanced?'ba-resultados':'prod-drop-list');list.scrollTop=75;
  nodes[advanced?'ba-texto':'prod-drop-inp']=input;
  if(advanced)r.renderBusqAvanz();else r._renderDropGlobal(input.value);
  assert.match(list.innerHTML,/2 disponible/);
  const label={textContent:'2 disponible',style:{}},item={dataset:advanced?{}:{pid:'p',cod:'ABC'},lastElementChild:{lastElementChild:label},getAttribute:()=>list.innerHTML.match(/onclick="([^"]+)"/)?.[1]};
  list.children=[item];list.querySelectorAll=()=>[item];
  const before=JSON.stringify([input,qty,price,row.dataset,list.scrollTop]);
  indicator.innerHTML=r.stockBadgeHTML('ABC',4);

  const listeners={};
  doc.addEventListener=(name,cb)=>{(listeners[name]??=[]).push(cb)};
  Object.assign(r,{_svLegacySelection:null,_svProductSelection:null,_svProductContinuationEpoch:0,_busqAvanzTimer:null});
  for(const name of ['cerrarBusquedaAvanzada','_svCloseProductSelection','_svCancelLegacySelection'])vm.runInContext(functionSource(name),r);
  const start=app.indexOf('function _svRetirarContinuacionAlEditar(');
  vm.runInContext(app.slice(start,app.indexOf('var _ventaMonedaActual =',start)),r);
  const drop=node('prod-drop-global'),modal=node('modal-busq-avanz');
  modal.remove=()=>{modal.isConnected=false};
  drop.style.display=advanced?'none':'block';
  node('prod-drop-list').replaceChildren=function(){this.innerHTML='';this.children=[]};
  node('stock-resumen-body').innerHTML='Sobrante: 2';
  const name='sisventas:'+event;
  if(event==='database-changed')r.fbDB={};
  if(event==='permissions-changed')r.svPuedeLeerDominio=()=>false;
  if(event==='session-changed')r.currentUserUid='other';
  if(event==='role-changed')r.currentRole='other';
  for(const fn of listeners[name]||[])fn({type:name});
  assert.equal(drop.style.display,'none');
  assert.equal(modal.isConnected,false);
  assert.equal(r._prodDropTR,null);assert.equal(r._busqAvanzTR,null);
  if(event==='page-changed')assert.match(indicator.innerHTML,/2 sobrante/);
  else{
   assert.match(indicator.innerHTML,/Disponible por consultar/);
   assert.match(r.stockBadgeHTML('ABC',4),/Disponible por consultar/);
   assert.doesNotMatch(node('stock-resumen-body').innerHTML,/Sobrante: 2/);
   if(!advanced)assert.doesNotMatch(list.innerHTML,/2 disponible/);else assert.equal(modal.isConnected,false);
  }
  assert.equal(JSON.stringify([input,qty,price,row.dataset,list.scrollTop]),before);
  assert.equal(reads,3);
 });
}
