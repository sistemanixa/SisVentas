'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const Model=require('../js/core/operational-read-model');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
for(const page of ['venta','presupuesto'])for(const advanced of [false,true]){
 test(page+' refresca sólo saldo · '+(advanced?'avanzada':'rápida'),()=>{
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
  const initial=indicator.innerHTML;
  visible=false;deliver(3);assert.equal(indicator.innerHTML,initial);assert.equal(label.textContent,'2 disponible');
  visible=true;deliver(5);assert.equal(label.textContent,'5 disponible');assert.match(indicator.innerHTML,/5 sobrante real/);
  if(page==='venta')assert.match(node('stock-resumen-body').innerHTML,/Necesario: 4/);
  for(const [element,key] of [[label,'textContent'],[indicator,'innerHTML'],[list,'innerHTML']]){
   let value=element[key];Object.defineProperty(element,key,{get:()=>value,set:v=>{events++;value=v}});
  }
  deliver(5);assert.equal(events,0);assert.equal(r.SisVentasCompras.state.loaded.inventario_operativo,true);
  doc.hidden=true;deliver(6);assert.equal(events,0);doc.hidden=false;onVisible();
  assert.equal(label.textContent,'6 disponible');
  subscriptions[Model.index+'/inventario_operativo']({val:()=>({_svCoverage:{ready:false}})});
  assert.equal(label.textContent,'Disponible por consultar');assert.match(indicator.innerHTML,/Disponible por consultar/);
  deliver(2,{reservado:3});assert.equal(label.textContent,'Disponible por consultar');assert.match(indicator.innerHTML,/Disponible por consultar/);
  assert.equal(doc.activeElement,input);assert.equal(JSON.stringify([input,qty,price,row.dataset,list.scrollTop]),before);
  assert.equal(reads,3);
 });
}
