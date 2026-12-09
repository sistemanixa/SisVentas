const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { readActiveApp } = require('./helpers/active-app');

const html = fs.readFileSync('index.html', 'utf8');
const app = readActiveApp().source;

test('venta conserva cliente principal y domicilio seleccionado', () => {
  assert.match(html, /id="cli-fbkey"/);
  assert.match(html, /<label>ID domicilio<\/label>/);
  assert.match(app, /clientePrincipalKey: vinculoClienteVenta\.clientePrincipalKey/);
  assert.match(app, /domicilioFbKey: vinculoClienteVenta\.domicilioFbKey/);
  assert.match(app, /direccionCliente: vinculoClienteVenta\.direccion/);
});

test('presupuesto y OT guardan el mismo vínculo canónico', () => {
  assert.match(app, /clientePrincipalKey: vinculoClientePpto\.clientePrincipalKey/);
  assert.match(app, /domicilioFbKey: vinculoClientePpto\.domicilioFbKey/);
  assert.match(app, /ot\.clientePrincipalKey = vinculo\.clientePrincipalKey/);
  assert.match(app, /ot\.domicilioFbKey = vinculo\.domicilioFbKey/);
});

test('cuenta corriente agrupa operaciones por cliente principal', () => {
  assert.match(app, /function _svClaveClientePrincipalRegistro/);
  assert.match(app, /var key = _svClaveClientePrincipalRegistro\(venta, indiceClientes\)/);
  assert.match(app, /var clavePrincipalPago = _svClaveClientePrincipalRegistro\(pago, indiceClientes\)/);
});

test('los selectores excluyen domicilios inactivos y los identifican por dirección', () => {
  assert.match(app, /filter\(function\(c\)\{ return c && c\.activo !== false; \}\)/);
  assert.match(app, /var categoria = _clienteCategoriaSede\(c\) \|\| 'Domicilio'/);
  assert.match(app, /Domicilio ID/);
});

test('la baja de un domicilio preserva los documentos históricos', () => {
  assert.match(app, /Dar de baja domicilio/);
  assert.match(app, /Se conservarán ventas, presupuestos, OT, cuenta corriente y credenciales/);
  assert.match(app, /updatesBaja\[FB_PATHS\.clientes \+ '\/' \+ cli\.fbKey \+ '\/activo'\] = false/);
});

const Continuity=require('./helpers/product-picker-continuity.cjs');
test('la carga de productos continúa automáticamente en venta y presupuesto', async () => {
 const path=require('node:path'),Runtime=require(path.join(Continuity.moduleRoot,'js/modules/product-picker-runtime')),Core=require(path.join(Continuity.moduleRoot,'js/core/product-picker')),Facts=require(path.join(Continuity.moduleRoot,'js/core/product-picker-direct-facts')),Bindings=require(path.join(Continuity.moduleRoot,'js/core/product-picker-bindings')),{Element}=require(path.join(Continuity.moduleRoot,'test/helpers/exterior-tabs-dom.cjs'));
 const rect={top:0,bottom:24,left:0,right:320,width:320,height:24};if(!Element.prototype.getBoundingClientRect)Element.prototype.getBoundingClientRect=function(){return rect;};
 for(const kind of ['sale','budget']){
  const f=Continuity.fixture(),row=f.row(kind);Continuity.connectRows(f,row,kind);require('node:vm').runInContext(Continuity.section('var _busqAvanzTR = null;','// addRow: usa crearFilaProducto'),f.c);Continuity.loadFunctions(f,['_prodNormalizarBusqueda','productoEstaActivo']);
  f.c.innerWidth=1280;f.c.innerHeight=900;f.c.escapeHTML=String;f.c.prodData={P:{fbKey:'P',codigo:'P-1',nombre:'Producto verificado',unidad:'Unidad',activo:true}};
  f.c.precioVentaCanonicoProducto=()=>({precioARS:139});f.c.stockOperativoProducto=()=>({general:0});f.c.estadoVigenciaPrecioProducto=()=>({vigente:true,estado:'vigente',ts:100});f.c.advertirStockProveedorFavorito=()=>{};f.c.avisoStockProveedorFavorito=()=>'';f.c.SVProductPickerDirectFacts=Facts;
  let verifies=0,hostOpens=0;
  f.c.SVProductSelector=Runtime.create({root:f.c,core:Core,bindings:Bindings,host:{create:()=>({open(){hostOpens++;throw Error('Legacy forms must not open the shared host');},close(){}})},source:{search(){throw Error('Legacy rendering does not search remotely');},async verify(){verifies++;return{selection:{productKey:'P'},code:'P-1',name:'Producto verificado',unit:'Unidad',quote:{amount:139,currency:'ARS',basis:'unit-sale'},checkedAt:100,incorporation:{itemType:'product',cost:{state:'known',unitARS:40,version:1,origin:'catalogo_verificado'}}};}}});
  f.c.abrirSelectorProducto(row.opener);const firstList=f.document.getElementById('prod-drop-list');assert(firstList.querySelector('.prod-drop-item[data-pid="P"]'));await f.c._selProdGlobal(firstList.querySelector('.prod-drop-item[data-pid="P"]'));
  assert.equal(row.price.value,'139');assert.equal(row.qty.value,'2');assert.equal(JSON.parse(row.tr.dataset.itemComercial).costoUnitarioCompra,40);while(f.timers.length)f.timers.shift()();
  assert.equal(verifies,1);assert.equal(hostOpens,0);assert.equal(f.sessions.length,0);assert.equal(row.body.children.length,2);assert.equal(row.body.children[0],row.tr);assert.equal(row.body.children[1].querySelector('.prod-sel-cod').textContent,'');assert.equal(f.c._prodDropTR,row.body.children[1]);assert.equal(f.document.getElementById('prod-drop-global').style.display,'block');f.c._svCloseProductSelection();
 }
});

test('kits y OT mantienen el selector listo para cargar el siguiente producto', async () => {
 for(const kind of ['kit','ot']){const f=Continuity.fixture(),owner=f.document.createElement('section');require('node:vm').runInContext(Continuity.section('var _busqAvanzTR = null;','// addRow: usa crearFilaProducto'),f.c);f.document.body.appendChild(owner);
  if(kind==='kit'){owner.id='kit-form-view';f.c._kitComponentesActual=[];f.c._kitEditandoFbKey=null;f.c._svKitCostCaptures=new WeakMap();f.c.renderComponentesKit=()=>{};f.c.calcKitTotales=()=>{};require('node:vm').runInContext(Continuity.section('var _svKitPicker =','function guardarKit()'),f.c);f.c.abrirSelectorProductoKit();}
  else{owner.id='ot-selector-prod-modal';owner.style.display='flex';f.c.otActualId='OT';f.c.otData=[{fbKey:'OT',estado:'abierta',materiales:[]}];f.c._otGuardandoDestinoAdicional=false;f.c._otCarritoAdicional=[];f.c.otRenderCarritoAdicional=()=>{};f.c.otEstaCerrada=()=>false;Continuity.loadFunctions(f,['otPuedeCorregirProductos']);require('node:vm').runInContext(Continuity.section('var _svOTAdditionalPicker=null;','function otRenderCarritoAdicional()'),f.c);f.c.otAgregarAlCarrito();}
  await Continuity.addFirst(f);await new Promise(setImmediate);assert.equal(f.sessions.length,2);assert.equal(f.sessions[1].config.consumer,kind==='kit'?'kits':'ot-adicional');assert.deepEqual(f.sessions[1].config.disabledProductKeys,['P']);assert.equal(kind==='kit'?f.c._kitComponentesActual.length:f.c._otCarritoAdicional.length,1);assert.equal(f.calls.filter(c=>c.kind==='verify').length,1);f.c._svCloseProductSelection();
 }
});

test('la ficha del cliente permite agregar otro domicilio', () => {
  assert.match(html, /id="hc-agregar-domicilio"[^>]+onclick="abrirNuevaSedeCliente\(clienteActualId\)"/);
  assert.match(app, /function abrirNuevaSedeCliente\(el\)/);
});

test('Clientes difiere la primera grilla y reutiliza la vista preparada al regresar', () => {
  assert.match(app, /function programarRenderTablaClientes\(filtro, mostrarCarga\)/);
  assert.match(app, /function mostrarEstadoCargaClientes\(texto\)/);
  assert.match(app, /requestAnimationFrame\(function\(\) \{[\s\S]*?requestAnimationFrame\(function\(\)/);
  assert.match(app, /requestIdleCallback\(completar, \{ timeout:700 \}\)/);
  assert.match(app, /vistaClientesLista[\s\S]*?_clientesUltimoRenderVersion === _clientesCacheVersion/);
  assert.match(app, /programarRenderTablaClientes\(filtroClientes, true\)/);
  assert.match(app, /CustomEvent\('sisventas:module-ready', \{ detail:\{ page:'clientes' \} \}\)/);
});

test('la revisión histórica sale del encabezado y queda como herramienta administrativa', () => {
  const bloqueClientes = html.slice(html.indexOf('id="page-clientes"'), html.indexOf('id="page-productos"'));
  assert.doesNotMatch(bloqueClientes, /Revisar repetidos/);
  assert.match(html, /id="mnt-targeted-reviews"[\s\S]*?data-mnt-action="clients"[^>]*data-mnt-page="clientes"/);
  assert.match(html, /onclick="SVMaintenanceCenter\.openClients\(\)"[^>]*>Revisar clientes<\/button>/);
});
