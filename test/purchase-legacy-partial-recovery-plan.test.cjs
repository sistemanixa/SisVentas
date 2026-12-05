'use strict';

const { test } = require('node:test');
const a = require('node:assert/strict');
const Partial = require('../cotizador/purchase-legacy-partial-recovery-plan');
const Approval = require('../cotizador/purchase-approval-materializer');
const Operational = require('../js/core/operational-read-model');
const Graph = require('../cotizador/sale-delete-target-index');
const Wire = require('../cotizador/commercial-models/purchase-approved-wire.v1');
const stamp = 1796460310000, journalStamp = stamp - 200;
const operationId = 'r_1796460309800_demo', orderKey = 'plan_demo_order', admission = 'compra_' + orderKey;
const ORDER = 'sisventas/ordenes/', STOCK = 'sisventas/inventario_operativo/', SALES = 'sisventas/ventas/';
const post = (plan, path) => plan.records.find(row => row.path === path)?.after;

function receipt({ linked = false } = {}) {
  const items = ['A', 'B'].map((productKey, index) => ({
    productoKey: productKey, codigo: 'SKU' + productKey, descripcion: 'Ficticio ' + productKey,
    cantidadOrdenada: 2, cantidadRecibida: 0, costoUnitario: 9,
    sourceLine: index, sourceOriginalUnit: 9, sourceSaleQty: 2
  }));
  const order = { fbKey: orderKey, numero: 'OC-ficticia', estado: 'enviada',
    ...(linked ? { ventaFbKey: 'sale0', ventaId: 'V-F' } : {}),
    items, recepcionPendiente: { id: operationId, ts: journalStamp, fecha: '2026-12-05', usuario: 'Operador ficticio',
      movements: items.map((item, index) => ({ index, item: structuredClone(item), qty: 1,
        costoUnitarioReal: 12, proveedor: 'Proveedor histórico', proveedorKey: 'provider0' })) } };
  const inventory = {
    A: { enCompra: 1, general: 4, reservado: 0, operaciones: { [admission]: stamp - 400, [operationId]: journalStamp } },
    B: { enCompra: 2, general: 3, reservado: 0, operaciones: { [admission]: stamp - 400 } }
  };
  if (linked) inventory.B.asignaciones = { other: { reservado: 7, consumido: 2 } };
  const sale = linked ? { items: items.map(item => ({
    productoFbKey: item.productoKey, qty: 2, cod: item.codigo, costoUnitarioCompra: 9, punit: 200
  })), total: 800, iva: 20, descuento: 7, subtotal: 700, ordenesCompraIds: [orderKey], costoTotal: 36,
    pagos: { unrelated: { monto: 75 } } } : null;
  return { action: 'receipt', orderKey, order, operationId, inventory, sale, stamp, coverageRevision: 6 };
}

test('legacy partial receipt touches only missing inventory and preserves both historical movement IDs on replay', () => {
  const input = receipt(), before = structuredClone(input), plan = Partial.plan(input);
  a.deepEqual(plan.records.map(row => row.path), [STOCK + 'B', ORDER + orderKey]);
  const stock = post(plan, STOCK + 'B'), order = post(plan, ORDER + orderKey);
  a.equal(stock.enCompra, 1);
  a.equal(stock.general, 4);
  a.equal(stock.operaciones[operationId], journalStamp);
  a.equal(stock.costoReferenciaStock.receipt, operationId);
  a.equal(order.recepciones[0].id, operationId);
  a.deepEqual(order.recuperacionesCompra[operationId].journal, before.order.recepcionPendiente);
  a.equal(order.estado, 'recepcion_parcial');
  a.ok(plan.preconditions.some(row => row.path === STOCK + 'A/operaciones/' + operationId && row.value === journalStamp));
  a.ok(plan.preconditions.some(row => row.path === STOCK + 'B/operaciones/' + operationId && row.present === false));
  a.deepEqual(input, before);
  const replay = Partial.plan({ ...input, order, inventory: { ...input.inventory, B: stock } });
  a.equal(replay.alreadyRecovered, true);
  a.deepEqual(replay.records, []);
});

test('linked receipt restores only its missing sale costs, its own reservation and the original receipt', () => {
  const input = receipt({ linked: true }), before = structuredClone(input), plan = Partial.plan(input);
  a.deepEqual(plan.records.map(row => row.path), [STOCK + 'B', SALES + 'sale0', ORDER + orderKey]);
  const sale = post(plan, SALES + 'sale0'), stock = post(plan, STOCK + 'B');
  a.equal(stock.general, before.inventory.B.general);
  a.equal(stock.reservado, 1);
  a.equal(stock.asignaciones.sale0.reservado, 1);
  a.deepEqual(stock.asignaciones.other, before.inventory.B.asignaciones.other);
  a.equal(sale.recepcionesAplicadas[operationId], stamp);
  a.deepEqual(sale.items.map(item => [item.cantidadCompraReal, item.costoRealCompraAcumulado, item.punit]),
    [[1, 12, 200], [1, 12, 200]]);
  for (const field of ['pagos', 'total', 'iva', 'descuento', 'subtotal']) a.deepEqual(sale[field], before.sale[field]);
  a.ok(plan.preconditions.some(row => row.path === SALES + 'sale0/recepcionesAplicadas/' + operationId &&
    row.present === false));
  a.deepEqual(input, before);
});

test('legacy cancellation withdraws only the remaining quantity from an unmarked product', () => {
  const input = receipt(), token = 'cancel_' + orderKey;
  input.action = 'cancellation';
  input.operationId = token;
  input.order.estado = 'cancelada';
  input.order.actualizadoEn = journalStamp;
  input.order.cancelacionPendiente = true;
  delete input.order.recepcionPendiente;
  delete input.inventory.A.operaciones[operationId];
  input.inventory.A.operaciones[token] = journalStamp + 10;
  input.inventory.A.enCompra = 0;
  input.order.items[1].cantidadRecibida = 1;
  input.inventory.B.enCompra = 1;
  const plan = Partial.plan(input);
  a.deepEqual(plan.records.map(row => row.path), [STOCK + 'B', ORDER + orderKey]);
  a.equal(post(plan, STOCK + 'B').enCompra, 0);
  a.equal(post(plan, STOCK + 'B').general, 3);
  a.deepEqual(post(plan, ORDER + orderKey).items, input.order.items);
  a.equal(post(plan, ORDER + orderKey).recuperacionesCompra[token].journal, true);
});

test('an unproved or shared balance preserves all journals and provides a product-specific remedy', () => {
  for (const change of [
    input => { input.inventory.B.enCompra = 1; },
    input => { input.inventory.B.enCompra = 6; },
    input => { input.inventory.B.operaciones.compra_other = journalStamp - 100; },
    input => { delete input.inventory.B.operaciones[admission]; },
    input => { input.inventory.B.operaciones[operationId] = false; },
    input => { input.inventory.B.costoReferenciaStock = { receipt: operationId, stamp: journalStamp }; }
  ]) {
    const input = receipt(); change(input);
    const before = structuredClone(input);
    a.throws(() => Partial.plan(input), error => error.statusCode === 409 && error.productKey === 'B' &&
      /[Cc]onciliá|[Vv]erificá|[Rr]evisá/.test(error.message));
    a.deepEqual(input, before);
  }
});

test('sale marker with missing stock marker, unmappable line or a different sale-order link is rejected', () => {
  const input = receipt({ linked: true });
  input.sale.recepcionesAplicadas = { [operationId]: journalStamp + 1 };
  a.throws(() => Partial.plan(input), { productKey: 'B' });
  delete input.sale.recepcionesAplicadas;
  input.sale.items[1].productoKey = 'foreign';
  a.throws(() => Partial.plan(input), { line: 1 });
  delete input.sale.items[1].productoKey;
  input.sale.ordenesCompraIds.push('other');
  a.throws(() => Partial.plan(input), { stage: 'la venta vinculada' });
});

test('when every product was posted, a missing sale marker recovers costs without touching any inventory', () => {
  const input = receipt({ linked: true });
  input.inventory.B.operaciones[operationId] = journalStamp;
  input.inventory.B.enCompra = 1;
  const { records } = Partial.plan(input);
  a.deepEqual(records.map(record => record.path), [SALES + 'sale0', ORDER + orderKey]);
});

test('materializer authorizes only the missing product and rejects a marker added before approval', async () => {
  const input = receipt(), db = {};
  function put(path, value) {
    const parts = path.split('/');
    const node = parts.slice(0, -1).reduce((row, field) => row[field] ||= {}, db);
    node[parts.at(-1)] = structuredClone(value);
  }
  const read = async path => structuredClone(path.split('/').reduce((row, field) => row?.[field], db) ?? null);
  const orderPath = ORDER + orderKey;
  for (const [path, record] of [[orderPath, input.order], ...Object.entries(input.inventory).map(([id, inv]) => [STOCK + id, inv])]) {
    for (const [leaf, value] of Object.entries(Operational.plan(path, null, record, 'original_seed'))) put(leaf, value);
  }
  const graph = await Graph.prepare(Object.fromEntries(await Promise.all(Graph.roots.map(async path => [path, await read(path)]))),
    { generation: 'fixture_partial_recovery' });
  for (const [path, value] of Object.entries(graph.patch)) put(path, value);
  put('sv_operational_read_config', { schema: 1, ready: true });
  input.order = await read(orderPath);
  input.inventory = Object.fromEntries(await Promise.all(['A', 'B'].map(async id => [id, await read(STOCK + id)])));
  input.coverageRevision = await read(Graph.ROOT + '/coverage/revision');
  const proposed = Partial.plan(input), before = structuredClone(db);
  const approvalInput = { ...proposed, operationId: 'separate_recovery_approval', actorUid: 'admin',
    authority: { role: 'admin', permissionRevision: 1, accessVersion: null }, stamp, read };
  const { approval } = await Approval.prepare(approvalInput), patch = Wire.buildPatch(approval);
  a.equal(patch[STOCK + 'B/enCompra'], 1);
  a.equal(Object.keys(patch).some(path => path.startsWith(STOCK + 'A/')), false);
  a.deepEqual(db, before);
  put(STOCK + 'B/operaciones/' + operationId, journalStamp);
  const race = structuredClone(db);
  await a.rejects(Approval.prepare(approvalInput), { code: 'SV_PURCHASE_APPROVAL_ORIGINAL' });
  a.deepEqual(db, race);
});
