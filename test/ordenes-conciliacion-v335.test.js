const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const purchaseOrders = fs.readFileSync(path.join(root, 'js', 'modules', 'purchase-orders.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const vm = require('node:vm');
const fixture = require('./helpers/ordenes-recepcion-fixture.cjs');

test('la recepción exige proveedor y costo final y conserva la comparación presupuestada', async () => {
  const start = purchaseOrders.indexOf('  function registerReceipt()');
  const end = purchaseOrders.indexOf('  async function finishReceipt(', start);
  assert.ok(start >= 0 && end > start);
  const order = {fbKey:'order',items:[{cantidadOrdenada:2,cantidadRecibida:0}]};
  const fields = {'.oc-receive-now':{value:'1'},'.oc-real-cost':{value:'0'},
    '.oc-item-provider':{value:'',selectedIndex:0,options:[{dataset:{name:'Proveedor real'}}]}};
  const notices = [], commands = [];
  const context = {state:{activeOrder:order},
    document:{querySelectorAll:()=>[{dataset:{orderIndex:'0'},querySelector:key=>fields[key]}]},
    window:{notify:message=>notices.push(message),currentRole:'admin',SVPurchaseActionPolicy:require('../js/core/purchase-action-policy.v1.js'),PERMISOS_ROLES:{admin:{indiceVersion:2,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}}}},
    finishReceipt:async (_,movements)=>commands.push(movements.map(m=>[m.qty,m.costoUnitarioReal,m.proveedorKey]))};
  const guards=purchaseOrders.slice(purchaseOrders.indexOf('  function purchaseActionAllowed('),purchaseOrders.indexOf('  function canVerifyPurchasePending('));
  context.receiptSession=null;
  Object.assign(context.window,{fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',fbDB:{}});
  const scope=purchaseOrders.slice(purchaseOrders.indexOf('  function captureReadContext('),purchaseOrders.indexOf('  function canReadPurchases('));
  vm.runInNewContext(scope+guards+purchaseOrders.slice(start,end),context);
  context.registerReceipt();
  assert.match(notices.at(-1),/Elegí el proveedor real/);
  fields['.oc-item-provider'].value='received';
  context.registerReceipt();
  assert.match(notices.at(-1),/Indicá el costo unitario real/);
  assert.equal(commands.length,0);
  fields['.oc-real-cost'].value='12.5';
  context.registerReceipt();
  assert.deepEqual(JSON.parse(JSON.stringify(commands)), [[[1,12.5,'received']]]);
  context.window.PERMISOS_ROLES.admin.acciones.ordenes.registrarRecepcion=false;
  context.registerReceipt();
  assert.equal(commands.length,1,'revoked receipt action cannot dispatch another command');
  assert.match(notices.at(-1),/No tenés permiso/);
  assert.match(purchaseOrders, /ocActualizarResultadoCompra\(this\)/);

  const {plan,lines}=fixture(),result=await plan('receipt',{lines});
  const received=result.records.find(r=>r.path==='sisventas/ordenes/order').after;
  assert.equal(received.items[0].costoUnitarioPresupuestado,10);
  assert.equal(received.totalPresupuestadoRecibido,10);
  assert.equal(received.totalRealRecibido,12.5);
  assert.equal(received.diferenciaCompra,-2.5);
  const labelStart=purchaseOrders.indexOf('  function purchaseDifferenceLabel(');
  const labelEnd=purchaseOrders.indexOf('  function updatePurchaseDifference(',labelStart);
  assert.ok(labelStart>=0&&labelEnd>labelStart);
  const labelContext={money:String};
  vm.runInNewContext(purchaseOrders.slice(labelStart,labelEnd),labelContext);
  assert.match(labelContext.purchaseDifferenceLabel(10,12.5),/Empeoró 2.5/);
  assert.match(labelContext.purchaseDifferenceLabel(10,8),/Mejoró 2/);
});

test('el costo real recibido se refleja de forma transaccional en la venta y su margen', async () => {
  const {plan,lines,records}=fixture(),before=structuredClone(records),result=await plan('receipt',{lines});
  assert.deepEqual(records,before);
  assert.deepEqual(result.records.map(r=>r.path).sort(),Object.keys(records).sort());
  const sale=result.records.find(r=>r.path==='sisventas/ventas/sale').after;
  assert.equal(sale.items[0].costoTotalCompra,22.5);
  assert.equal(sale.costoTotal,22.5);
  assert.equal(sale.margenPct,77.5);
  assert.equal(sale.total,121);
  assert.equal(sale.responsableUid,'original');
  assert.ok(result.targets.some(t=>t.path==='sisventas/ventas/sale/items/0/costoTotalCompra'&&t.value===22.5));
  assert.ok(result.targets.some(t=>t.path==='sisventas/ventas/sale/margenPct'&&t.value===77.5));
});

test('la OC dispone de un comprobante imprimible con proveedor e items', () => {
  assert.match(purchaseOrders, /ocImprimirOrdenActual/);
  assert.match(purchaseOrders, /CONCILIACIÓN DE COMPRA/);
  assert.match(purchaseOrders, /Proveedor/);
  assert.match(purchaseOrders, /window\.print/);
  assert.match(purchaseOrders, /hasReceipts \? '<button class="btn" onclick="ocImprimirOrdenActual/);
  // La OC se prepara después de verificar la sesión, desde el cargador activo.
  const loaderPath = index.match(/src="\.\/(js\/core\/session-assets\.js)\?[^"\s]+"/);
  assert.ok(loaderPath, 'el índice debe cargar el manifiesto de módulos de sesión');
  const loader = fs.readFileSync(path.join(root, loaderPath[1]), 'utf8');
  assert.match(loader, /purchase-orders\.js\?v=[^'"\s]+/);
});

test('el detalle de OC adopta la regla general de columnas con una clave estable', () => {
  assert.match(purchaseOrders, /id="oc-order-items-table"/);
  assert.match(purchaseOrders, /data-sv-column-key="ordenes:detalle-conciliacion"/);
});
