'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const Model=require('../js/core/operational-read-model');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
const app=require('./helpers/active-app').readActiveApp().source;
for(const event of ["early","late","hidden","hidden-return","revision","session","base","closed"])for(const page of ["venta","ordenes"]){ if(event==='closed'&&page==='venta')continue;const advanced=false;
 test(event+' '+page+' refresca sólo saldo · '+(advanced?'avanzada':'rápida'),()=>{
  let active='venta',visible=true,reads=0;
  const subscriptions={},nodes={},p={fbKey:'p',codigo:'ABC',nombre:'Ensayo'};
  const node=id=>nodes[id]??={id,dataset:{purchaseV2:"1"},style:{},classList:{contains:key=>key==='active'&&id==='page-'+active},isConnected:true,getClientRects:()=>visible?[{}]:[],querySelectorAll:()=>[]};
  const input={value:'ABC',selectionStart:2},qty={value:'4'},price={value:'187,25',dataset:{raw:'187.25'}},indicator={};
  const row={dataset:{productoFbKey:'p'},querySelector:key=>({'.qty':qty,'.price':price,'.prod-sel-cod':{textContent:'ABC'},'.stock-ind':indicator})[key]};
  const body=node('det-body');body.querySelectorAll=()=>[row];row.closest=q=>q==='#'+body.id?body:null;
  const listeners={};const doc={activeElement:input,addEventListener(name,callback){(listeners[name]??=[]).push(callback);},getElementById:node,querySelectorAll:q=>q==='#det-body tr'?[row]:[]};
  const r={document:doc,console,setTimeout,clearTimeout,URL,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbRef:(_,path)=>path,fbOnValue:(path,fn)=>{reads++;subscriptions[path]=fn;return ()=>{}},permisoModulo:()=>true,svPuedeLeerDominio:()=>true,svCapturarContextoOperacion:()=>()=>true,SVOperationalReadModel:Model,SVInventoryBalanceConsumers:require('../js/core/inventory-balance-consumers.v1'),prodData:{p},stockData:{},getComputedStyle:()=>({}),esProductoManoDeObra:()=>false,escapeHTML:String,productoEstaActivo:()=>true,imagenProductoItemHTML:()=>'',precioVentaCanonicoProducto:()=>({precioARS:100}),estadoVigenciaPrecioProducto:()=>({vigente:true}),_prodNormalizarBusqueda:String,_prodCoincideBusqueda:()=>true,_prodDropTR:row,_busqAvanzTR:row,_svManualClassicContext:null};
  r.PERMISOS_ROLES.admin.indiceRevision=1;
  r.svCapturarContextoOperacion=()=>{const db=r.fbDB,user=r.fbAuth.currentUser;return ()=>r.fbDB===db&&r.fbAuth.currentUser===user};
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
  indicator.innerHTML=r.stockBadgeHTML('ABC',4);


  Object.assign(r,{_svLegacySelection:null,_svProductSelection:null,_svProductContinuationEpoch:0,_busqAvanzTimer:null});
  for(const name of ['cerrarBusquedaAvanzada','_svCloseProductSelection','_svCancelLegacySelection'])vm.runInContext(functionSource(name),r);
  const start=app.indexOf('function _svRetirarContinuacionAlEditar(');
  vm.runInContext(app.slice(start,app.indexOf('var _ventaMonedaActual =',start)),r);
  const drop=node('prod-drop-global'),modal=node('modal-busq-avanz');
  modal.remove=()=>{modal.isConnected=false};
  drop.style.display=advanced?'none':'block';
  node('prod-drop-list').replaceChildren=function(){this.innerHTML='';this.children=[]};
  node('stock-resumen-body').innerHTML='Sobrante: 2';

  const fire=name=>{for(const fn of listeners[name]||[])fn({type:name})};
  for(const name of ['actualizarStockFila','abrirSelectorProductoManual','abrirSelectorProducto','_svFinishClassicContext'])vm.runInContext(functionSource(name),r);
  Object.assign(r,{SVPurchaseActionPolicy:{allowed:()=>true},_crearDropGlobal(){},innerWidth:1280,innerHeight:720});
  doc.body={};input.focus=()=>doc.activeElement=input;list.insertAdjacentHTML=(_,html)=>list.innerHTML+=html;
  const opener=node('open');opener.getBoundingClientRect=drop.getBoundingClientRect=()=>({left:0,top:0,bottom:10,right:10});
  const open=()=>{node('oc-manual-provider').value='vendor';r.ocAbrirSelectorManual(opener);assert.ok(r._svManualClassicContext.captureContext().allowed)};
  qty.closest=()=>row;qty.value='7';doc.activeElement=qty;r.actualizarStockFila(qty);
  active='dashboard';r.svPuedeLeerDominio=()=>false;fire('sisventas:permissions-changed');
  r.svPuedeLeerDominio=()=>true;fire('sisventas:permissions-changed');
  const count=reads;
  if(event==='early'||event==='hidden-return')deliver(5);
  if(event==='hidden-return')doc.hidden=true;
  function invalidate(){
    if(event==='revision')r.PERMISOS_ROLES.admin.indiceRevision++;
    if(event==='session')r.fbAuth.currentUser={uid:'u'};
    if(event==='base')r.fbDB={};
  }
  if(page==='venta'&&['revision','session','base'].includes(event)){deliver(5);invalidate();}
  active=page;
  for(const f of listeners['sisventas:page-changed']||[])f({detail:{page}});
  if(page==='ordenes'){
    open();
    label.textContent=list.innerHTML.includes('5 disponible')?'5 disponible':'Disponible por consultar';
    list.children=[item];
    invalidate();
    if(event==='closed')r._svCloseProductSelection();
  }
  if(event==='hidden')doc.hidden=true;
  if(!['early','hidden-return'].includes(event))deliver(5);
  if(doc.hidden){
    if(event==='hidden'||page==='venta')assert.doesNotMatch(page==='venta'?indicator.innerHTML:label.textContent,/comprar 2|5 disponible/);
    doc.hidden=false;fire('visibilitychange');
  }
  if(['revision','session','base','closed'].includes(event)){
    assert.doesNotMatch(page==='venta'?indicator.innerHTML:label.textContent,/comprar 2|5 disponible/);
    if(event==='closed')assert.equal(drop.style.display,'none');
    return;
  }
  const html=page==='venta'?indicator.innerHTML:label.textContent;
  assert.equal(qty.value,'7');assert.equal(price.value,'187,25');assert.equal(reads,count);
  assert.equal(r.stockData.ABC.real,5);
  assert.equal(doc.activeElement,page==='venta'?qty:input);
  assert.match(html,page==='venta'?/comprar 2/:/5 disponible/);
 });
}
