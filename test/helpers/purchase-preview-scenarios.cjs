'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

const uid = 'fixture_admin';
function originals(sourceRoot) {
  const load = file => require(path.resolve(sourceRoot, file));
  const preview = load('scripts/serve-purchase-emulator-preview.cjs').originals();
  preview.listas_materiales.list.cliente = 'Cliente local ficticio';
  preview.listas_materiales.exterior.cliente = 'Cliente exterior ficticio';
  Object.assign(preview.listas_materiales.exterior.simuladorParaguay.parameters,
    { remoteTotalARS: 0, usdMode: 'manual', usdtExchange: 'manual' });
  const fixtures = load('test/helpers/purchase-split-local-fixture.cjs');
  const split = fixtures.getPurchaseSource();
  const historical = fixtures.recoveryFixture().originals;
  // Keep order/item identity data from each fixture. Only adapt this fixture's
  // shared catalog and provider references where they actually occur.
  const py = preview.proveedores.provider_py;
  for (const list of Object.values(split.listas_materiales)) {
    list.cliente ||= list.origen === 'conjunta' ? 'Compra conjunta ficticia' : 'Cliente ficticio ' + list.ventaId;
    for (const item of list.items) Object.assign(item, {
      productoKey: 'product_joint', proveedorKey: 'provider_py', proveedor: py.nombre
    });
    if (list.simuladorParaguay) {
      Object.assign(list.simuladorParaguay.parameters, { usdMode: 'manual', usdtExchange: 'manual' });
      for (const row of list.simuladorParaguay.rows) {
        Object.assign(row, {
          productKey: 'product_joint', providerKey: 'provider_py', provider: py.nombre,
          key: 'product_joint|' + row.sourceLine + '|provider_py'
        });
        if (row.reference) row.reference.providerKey = 'provider_py';
      }
    }
  }
  for (const sale of Object.values(split.ventas)) sale.items[0].productoKey = 'product_joint';
  split.productos = { product_joint: {
    ...split.productos.product, codigo: 'P1', nombre: 'Producto conjunto ficticio',
    proveedores: preview.productos.product.proveedores.filter(provider => provider.proveedorKey === 'provider_py')
  } };
  split.inventario_operativo = { product_joint: split.inventario_operativo.product };
  delete split.proveedores;
  delete historical.proveedores; // Both historical movements reference the existing local provider key.
  historical.productos = Object.fromEntries(Object.keys(historical.inventario_operativo).map(key =>
    [key, { codigo: key, nombre: 'Material histórico ficticio ' + key, activo: true }]));
  for (const part of [split, historical]) {
    for (const [domain, rows] of Object.entries(part)) {
      preview[domain] ||= {};
      for (const [key, row] of Object.entries(rows)) {
        assert.ok(!Object.hasOwn(preview[domain], key), domain + '/' + key + ' repetido');
        preview[domain][key] = row;
      }
    }
  }
  for (const [id, list] of Object.entries(preview.listas_materiales)) {
    if (list.ventaFbKey) assert.equal(preview.ventas[list.ventaFbKey].listaMaterialesId, id);
    for (const item of list.items) assert.ok(preview.productos[item.productoKey]);
  }
  for (const order of Object.values(preview.ordenes)) for (const item of order.items) assert.ok(preview.productos[item.productoKey]);
  return preview;
}

async function verify(sourceRoot, backendRoot) {
  const load = file => require(path.resolve(sourceRoot, 'test/helpers', file));
  const raw = load('purchase-raw-loader.cjs').create(backendRoot);
  const state = await load('purchase-native-runtime.cjs').seed(raw, originals(sourceRoot), uid);
  const F = raw.require('./sale-financial-dependencies-model');
  const planner = raw.require('./purchase-business-planner');
  const materializer = raw.require('./purchase-approval-materializer');
  const read = async key => F.normalizeRtdb(key.split('/').reduce((value, segment) => value?.[segment], state) ?? null);
  const query = async (key, field, value) => Object.fromEntries(Object.entries(await read(key) || {})
    .filter(([, row]) => field.split('/').reduce((current, segment) => current?.[segment], row) === value));
  for (const [kind, key, input] of [
    ['prepare-sale', 'ventas/sale_unprepared', { saleKey: 'sale_unprepared' }],
    ['confirm', 'listas_materiales/list', { listKey: 'list' }],
    ['confirm', 'listas_materiales/exterior', { listKey: 'exterior' }],
    ['joint-split', 'listas_materiales/joint', { listKey: 'joint' }],
    ['recover-journal', 'ordenes/orden_historica', { target: 'order', key: 'orden_historica' }]
  ]) {
    const operationId = 'demo_' + kind + '_' + key.split('/').at(-1);
    const stamp = Date.now();
    const request = { schema: 1, operationId, kind, actorUid: uid, role: 'admin', permissionRevision: 1,
      input: { ...input, expectedHash: F.sourceDigest(await read('sisventas/' + key)) } };
    const plan = await planner.plan({ request, read, query, actor: uid, stamp });
    const approval = await materializer.prepare({ operationId, actorUid: uid, authority: {
      role: 'admin', permissionRevision: 1, accessVersion: null
    }, ...plan, read, stamp, approvalSchema: 2 });
    console.log(kind, key, plan.records.length + ' records', Object.keys(approval.approval.targets).length + ' targets');
  }
}

module.exports = { originals, verify };

if (require.main === module) {
  const [sourceRoot, backendRoot] = process.argv.slice(2);
  assert.ok(sourceRoot && backendRoot, 'Indicá sourceRoot y backendRoot');
  verify(sourceRoot, backendRoot).catch(error => { console.error(error); process.exitCode = 1; });
}
