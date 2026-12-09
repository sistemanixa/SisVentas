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
 for(const kind of ['sale','budget']){const f=Continuity.fixture(),row=f.row(kind);Continuity.connectRows(f,row,kind);f.c.abrirSelectorProducto(row.opener);await Continuity.addFirst(f);assert.equal(row.price.value,'139');assert.equal(JSON.parse(row.tr.dataset.itemComercial).costoUnitarioCompra,40);while(f.timers.length)f.timers.shift()();assert.equal(f.sessions.length,2);assert.equal(f.sessions[1].config.consumer,kind==='sale'?'venta':'presupuesto');assert.equal(row.body.children.length,2);assert.equal(row.body.children[0],row.tr);assert.equal(row.body.children[1].querySelector('.prod-sel-cod').textContent,'');f.c._svCloseProductSelection();}
});
test('kits y OT mantienen el selector listo para cargar el siguiente producto', async () => {
 for(const kind of ['kit','ot']){const f=Continuity.fixture(),owner=f.document.createElement('section');f.document.body.appendChild(owner);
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
