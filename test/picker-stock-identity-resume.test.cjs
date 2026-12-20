'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const Model=require('../js/core/operational-read-model');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
for(const mode of ['order','order-error','reverse','uid','base','auth','revision','expired-delivery'])for(const page of ['venta','presupuesto'])for(const advanced of [false,true]){
 test(mode+' '+page+' refresca sólo saldo · '+(advanced?'avanzada':'rápida'),()=>{
  let active=page,visible=true,reads=0;
  const subscriptions={},nodes={},p={fbKey:'p',codigo:'ABC',nombre:'Ensayo'};
  const node=id=>nodes[id]??={id,style:{},classList:{contains:key=>key==='active'&&id==='page-'+active},isConnected:true,getClientRects:()=>visible?[{}]:[],querySelectorAll:()=>[]};
  const input={value:'ABC',selectionStart:2},qty={value:'4'},price={value:'187,25',dataset:{raw:'187.25'}},indicator={};
  const row={dataset:{productoFbKey:'p'},querySelector:key=>({'.qty':qty,'.price':price,'.prod-sel-cod':{textContent:'ABC'},'.stock-ind':indicator})[key]};
  const body=node(page==='venta'?'det-body':'pp-body');body.querySelectorAll=()=>[row];row.closest=q=>q==='#'+body.id?body:null;
  let onVisible;const doc={activeElement:input,addEventListener(name,callback){if(name==='visibilitychange')onVisible=callback;},getElementById:node,querySelectorAll:q=>q==='#det-body tr'&&page==='venta'?[row]:[]};
  const r={document:doc,console,setTimeout,clearTimeout,URL,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},PERMISOS_ROLES:{admin:{indiceRevision:1}},fbDB:{},fbRef:(_,path)=>path,fbOnValue:(path,fn,err)=>{subscriptions[path+'!']=err;reads++;subscriptions[path]=fn;return ()=>{}},permisoModulo:()=>true,svPuedeLeerDominio:()=>true,svCapturarContextoOperacion:()=>()=>true,SVOperationalReadModel:Model,SVInventoryBalanceConsumers:require('../js/core/inventory-balance-consumers.v1'),prodData:{p},stockData:{},getComputedStyle:()=>({}),esProductoManoDeObra:()=>false,escapeHTML:String,productoEstaActivo:()=>true,imagenProductoItemHTML:()=>'',precioVentaCanonicoProducto:()=>({precioARS:100}),estadoVigenciaPrecioProducto:()=>({vigente:true}),_prodNormalizarBusqueda:String,_prodCoincideBusqueda:()=>true,_prodDropTR:row,_busqAvanzTR:row,_svManualClassicContext:null};
  r.window=r;vm.createContext(r);vm.runInContext(source,r);
  for(const name of ['_prodTextosBusqueda','_prodTextosBusquedaNormalizados','_prodCoincideBusqueda','_prodNormalizarBusqueda','_svMasProductosLocales','stockOperativoProducto','refrescarStockOperativoCatalogo','_svElementoVisible','stockBadgeHTML','actualizarResumenStock','renderBusqAvanz','_renderDropGlobal'])vm.runInContext(functionSource(name),r);
  const app=require('./helpers/active-app').readActiveApp().source;
  Object.assign(r,{_svLegacySelection:null,_svProductSelection:null,_svProductContinuationEpoch:0,_busqAvanzTimer:null});
  for(const name of ['svCapturarContextoOperacion','cerrarBusquedaAvanzada','_svCloseProductSelection','_svCancelLegacySelection'])vm.runInContext(functionSource(name),r);
  const start=app.indexOf('function _svRetirarContinuacionAlEditar(');
  vm.runInContext(app.slice(start,app.indexOf('var _ventaMonedaActual =',start)),r);
  const drop=node('prod-drop-global'),modal=node('modal-busq-avanz');
  modal.remove=()=>{modal.isConnected=false};
  drop.style.display=advanced?'none':'block';
  node('prod-drop-list').replaceChildren=function(){this.children=[]};
  r.SisVentasCompras.start();

  r._prodBusquedaListaCache=new WeakMap();
  const limit=advanced?120:80, q={fbKey:'q',codigo:'XYZ',nombre:'Segundo',proveedor:'Norte'};
  p.proveedor='Norte';
  const fillers=Array.from({length:limit},(_,i)=>({fbKey:'d'+i,codigo:'F'+i,nombre:'Otros',proveedor:'Norte'}));
  const excluded={fbKey:'ignored',codigo:'IGN',nombre:'Sin coincidencia',proveedor:'Sur'};
  r.prodData=Object.fromEntries([excluded,...fillers,p,q].map(x=>[x.fbKey,x]));
  const path=Model.index+'/inventario_operativo';
  let revision=0;
  function deliver(a,b,expired=false){
   revision++;
   const item=general=>({general,stockFlowRevision:revision,_svReadRevision:revision,enCompra:0});
   subscriptions[path]({val:()=>({_svCoverage:{schema:1,ready:true,baselineCount:2,sourceHash:'a'.repeat(64)},p:item(a),q:item(b)})});
   assert.equal(r.SisVentasCompras.state.loaded.inventario_operativo,expired?undefined:true);
  }
  deliver(2,9);
  const list=node(advanced?'ba-resultados':'prod-drop-list');list.scrollTop=75;
  input.value='norte';input.selectionStart=3;
  nodes[advanced?'ba-texto':'prod-drop-inp']=input;node('ba-campo').value='proveedor';
  doc.createElement=()=>({remove(){this.parentNode=null},insertAdjacentHTML(pos,html){add(html)}});
  list.appendChild=b=>{b.parentNode=list;list.more=b};
  function add(html){
   const fragments=html.split(advanced?'<div onclick="seleccionarProdAvanz(':'<div class="prod-drop-item" ').slice(1);
   for(const frag of fragments){
    const [pid,cod]=advanced?frag.match(/^'([^']+)','([^']+)'/).slice(1):frag.match(/data-pid="([^"]+)" data-cod="([^"]+)"/).slice(1);
    const label={textContent:frag.match(/[0-9]+ disponible|Disponible por consultar/)[0],style:{}};
    list.children.push({dataset:{pid,cod},lastElementChild:{lastElementChild:label},getAttribute:()=> 'seleccionarProdAvanz('+frag.split('"')[0]});
   }
  }
  Object.defineProperty(list,'innerHTML',{set(html){this.children=[];add(html)}});
  function render(){if(advanced)r.renderBusqAvanz();else r._renderDropGlobal(input.value)}
  render();assert.equal(list.children.length,limit);list.more.onclick();assert.equal(list.more.parentNode,null);
  assert.deepEqual(list.children.map(x=>x.dataset.pid),[...fillers,p,q].map(x=>x.fbKey));
  if(advanced)for(const item of list.children)delete item.dataset.pid;
  if(mode==='reverse')list.children.splice(-2,2,...list.children.slice(-2).reverse());
  if(mode.startsWith('order')){delete r.prodData.p;r.prodData.p=p}
  const labels=()=>list.children.slice(-2).map(x=>x.lastElementChild.lastElementChild.textContent);
  indicator.innerHTML=r.stockBadgeHTML('ABC',4);
  const before=JSON.stringify([input,qty,price,row.dataset,list.scrollTop]);
  doc.hidden=true;onVisible();
  const error=mode==='order-error';
  if(error)subscriptions[path+'!'](Error('lectura'));else deliver(5,13);
  assert.deepEqual(labels(),mode==='reverse'?['9 disponible','2 disponible']:['2 disponible','9 disponible']);
  if(mode==='uid')r.currentUserUid='otro';
  if(mode==='base')r.fbDB={};
  if(mode==='auth')r.fbAuth.currentUser={uid:'u'};
  if(mode==='revision')r.PERMISOS_ROLES.admin.indiceRevision++;
  if(mode==='expired-delivery'){r.fbDB={};deliver(99,99,true);}
  doc.hidden=false;onVisible();
  if(!mode.startsWith('order')&&mode!=='reverse'){
    assert.equal(drop.style.display,'none');assert.equal(modal.isConnected,false);
    assert.equal(r._prodDropTR,null);assert.equal(r._busqAvanzTR,null);
    deliver(99,99,true);
    assert.match(indicator.innerHTML,/Disponible por consultar/);
    assert.equal(reads,3);assert.equal(JSON.stringify([input,qty,price,row.dataset,list.scrollTop]),before);
    return;
  }
  assert.equal(doc.activeElement,input);assert.equal(JSON.stringify([input,qty,price,row.dataset,list.scrollTop]),before);
  assert.equal(reads,3);
  assert.deepEqual(labels(),error?['Disponible por consultar','Disponible por consultar']:mode==='reverse'?['13 disponible','5 disponible']:['5 disponible','13 disponible']);
  assert.match(indicator.innerHTML,error?/Disponible por consultar/:/5 sobrante real/);
 });
}
