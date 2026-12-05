'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Split = require('../cotizador/purchase-preparation-split-plan');
const Resolve = require('../js/core/purchase-split-model');
const References = require('../cotizador/purchase-split-reference-guard');
const Legacy = require('../cotizador/purchase-legacy-journal-recovery-plan');
const Graph = require('../cotizador/sale-delete-target-index');
const Operational = require('../js/core/operational-read-model');
const Approval = require('../cotizador/purchase-approval-materializer');
const Wire = require('../cotizador/commercial-models/purchase-approved-wire.v1');
const stamp = 1796393000000;

function splitFixture() {
  const child = id => ({
    estado: 'preparacion', compraConjuntaId: 'joint', ventaFbKey: id,
    _svReadRevision: 2, _svReadOperation: 'original_operation',
    items: [0, 1].map(linea => ({ productoKey: 'P', codigo: 'SKU', linea, proveedorKey: 'E', cantidadNecesaria: 2 }))
  });
  return {
    jointKey: 'joint', operationId: 'split_operation', stamp, actor: 'acting_admin',
    ordersByList: { joint: {}, A: {}, B: {} }, coverageRevision: 8, stock: null,
    children: { A: child('saleA'), B: child('saleB') },
    joint: {
      origen: 'conjunta', estado: 'preparacion', _svReadRevision: 4, _svReadOperation: 'original_operation',
      items: [{ costoHistorico: 0 }], audit: { old: { note: 'evidencia' } },
      sources: [{ listId: 'A', ventaFbKey: 'saleA', revenue: 100, baseline: 5 },
        { listId: 'B', ventaFbKey: 'saleB', revenue: 150, baseline: 20 }],
      simuladorParaguay: {
        version: 6, parameters: { usd: 1000, remoteTotalARS: 999 },
        rows: [{ key: 'P|A:0|E', sourceListId: 'A', qty: 1.25, agreed: 0 },
          { key: 'P|A:1|E', sourceListId: 'A', qty: 2, agreed: 7 },
          { key: 'P|B:1|E', sourceListId: 'B', qty: 2, agreed: 12 }],
        extras: [{ productKey: 'P', qty: 1, agreed: 3.2 }], complete: true
      }
    }
  };
}

function prepared(input) {
  const result = Split.plan(input);
  return Object.fromEntries(result.records.map(record => [record.path.split('/').at(-1), {
    ...record.after, _svReadRevision: (record.before?._svReadRevision || 0) + 1, _svReadOperation: input.operationId
  }]));
}

test('split preserves the originals, sends extras to one draft and materializes by exact index', async () => {
  const input = splitFixture(), before = structuredClone(input), projected = prepared(input);
  assert.deepEqual(Object.keys(projected), ['joint', 'A', 'B', 'ST_split_operation']);
  assert.deepEqual(projected.joint.audit, before.joint.audit);
  assert.deepEqual(projected.joint.simuladorParaguay, before.joint.simuladorParaguay);
  assert.equal(projected.A.compraConjuntaId, undefined);
  assert.deepEqual(Resolve.resolve({ childKey: 'ST_split_operation', child: projected.ST_split_operation,
    joint: projected.joint }).value.simuladorParaguay.extras, before.joint.simuladorParaguay.extras);
  const args = { childKey: 'A', child: projected.A, joint: projected.joint, coverageRevision: 8 };
  const expected = Resolve.resolve(args).expected;
  const { records, preconditions } = Split.materialize({ ...args, expected });
  assert.equal(records.length, 1);
  assert.equal(records[0].after.splitBase, undefined);
  assert.deepEqual(records[0].after.simuladorParaguay.rows.map(row => [row.key, row.qty, row.agreed]),
    [['P|0|E', 1.25, 0], ['P|1|E', 2, 7]]);
  assert.equal(records[0].after.simuladorParaguay.parameters.remoteTotalARS, '');
  assert.equal(preconditions.at(-1).value, input.operationId);
  assert.deepEqual(input, before);
  await assert.rejects(References.check({ recordKey: 'joint', record: projected.joint,
    read: async path => projected[path.split('/')[2]].splitBase || null }), { code: 'SV_PURCHASE_SPLIT_BASE_IN_USE' });
  assert.throws(() => Split.materialize({ ...args, expected: expected.map(row => ({ ...row, revision: -1 })) }));
  assert.throws(() => Split.plan({ ...input, joint: projected.joint, children: { A: projected.A, B: projected.B } }));
});

test('split rejects foreign or duplicate lines, existing orders, missing indexed proof and a stock collision', () => {
  const cases = [
    input => { input.joint.simuladorParaguay.rows[0].sourceListId = 'other'; },
    input => { input.joint.simuladorParaguay.rows.push(input.joint.simuladorParaguay.rows[0]); },
    input => { input.ordersByList.A.order = {}; },
    input => { input.children.A.ordenesIds = { existing: true }; },
    input => { delete input.ordersByList.B; },
    input => { input.stock = {}; }
  ];
  for (const corrupt of cases) {
    const input = splitFixture();
    corrupt(input);
    assert.throws(() => Split.plan(input), { code: 'SV_PURCHASE_SPLIT_REVIEW' });
  }
});

function receiptFixture(linked = false) {
  const operationId = 'r_1796390000000_abc', date = stamp - 500, orderKey = 'order0';
  const item = { productoKey: 'prod', codigo: 'SKU', cantidadOrdenada: 2, costoUnitario: 9 };
  return {
    action: 'receipt', operationId, stamp, orderKey,
    order: {
      estado: 'enviada', items: [item], recepciones: [{ id: 'previous' }],
      ...(linked ? { ventaFbKey: 'sale0', ventaId: 'V-FICTICIA' } : {}),
      recepcionPendiente: { id: operationId, fecha: '2026-12-04', ts: date, usuario: 'Operador previo',
        movements: [{ index: 0, item: structuredClone(item), qty: 2, proveedor: 'Proveedor',
          proveedorKey: 'p0', costoUnitarioReal: 13 }] }
    },
    inventory: { prod: { general: 6, reservado: 3, operaciones: { [operationId]: date, other: date } } },
    sale: linked ? { items: [{ cod: 'SKU', qty: 2, cantidadCompraReal: 2, costoRealCompraAcumulado: 26 }],
      total: 100, pagos: { old: 12 }, recepcionesAplicadas: { [operationId]: date + 12 } } : null
  };
}

for (const linked of [false, true]) test('legacy receipt finalizes only the order and replays with no writes, linked=' + linked, () => {
  const input = receiptFixture(linked), before = structuredClone(input);
  const { records, preconditions } = Legacy.plan(input);
  assert.deepEqual(records.map(record => record.path), ['sisventas/ordenes/order0']);
  const next = records[0].after;
  assert.equal(next.estado, 'recibida');
  assert.equal(next.totalRealRecibido, 26);
  assert.equal(next.totalPresupuestadoRecibido, 18);
  assert.equal(next.recepciones.length, 2);
  assert.equal(next.recepciones[1].id, input.operationId);
  assert.deepEqual(next.recuperacionesCompra[input.operationId].journal, input.order.recepcionPendiente);
  assert.equal(next.recepcionPendiente, undefined);
  assert.equal(preconditions.length, linked ? 3 : 1);
  assert.deepEqual(input, before);
  assert.deepEqual(Legacy.plan({ ...input, order: next }).records, []);
});

test('legacy receipt with a verified list and sibling changes only the derived list status', () => {
  const input = receiptFixture(true);
  input.order.listaMaterialesId = 'list0';
  input.list = { estado: 'ordenada', ordenesIds: ['order0', 'sibling'], receivedCost: 26 };
  input.relatedOrders = { order0: structuredClone(input.order), sibling: { listaMaterialesId: 'list0', estado: 'recibida' } };
  input.coverageRevision = 2;
  const { records } = Legacy.plan(input);
  assert.equal(records[1].path, 'sisventas/listas_materiales/list0');
  assert.deepEqual(records[1].after, { ...input.list, estado: 'recibida', recibidaEn: stamp });
  input.relatedOrders.sibling.estado = 'enviada';
  assert.equal(Legacy.plan(input).records.length, 1);
});

test('legacy receipt with missing side effects, stale row, duplicate operation or unexplained stock fails without writes', () => {
  for (const corrupt of [
    input => { delete input.inventory.prod.operaciones[input.operationId]; },
    input => { delete input.sale.recepcionesAplicadas[input.operationId]; },
    input => { input.order.items[0].cantidadOrdenada = 3; },
    input => { input.order.recepciones.push({ id: input.operationId }); },
    input => { input.order.recepcionPendiente.movements.push(input.order.recepcionPendiente.movements[0]); },
    input => { input.sale.items[0].cantidadCompraReal = 1; }
  ]) {
    const input = receiptFixture(true);
    corrupt(input);
    const before = structuredClone(input);
    assert.throws(() => Legacy.plan(input), { code: 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' });
    assert.deepEqual(input, before);
  }
});

test('legacy cancellation requires its own marker on every product and archives the original journal', () => {
  const input = { action: 'cancellation', stamp, orderKey: 'oc', operationId: 'cancel_oc',
    order: { estado: 'cancelada', cancelacionPendiente: true, items: [{ productoKey: 'X' }, { productoKey: 'Y' }] },
    inventory: { X: { operaciones: { cancel_oc: stamp - 5 } }, Y: { operaciones: { cancel_oc: stamp - 4 } } } };
  const { records, preconditions } = Legacy.plan(input);
  assert.equal(records.length, 1);
  const next = records[0].after;
  assert.equal(next.recuperacionesCompra.cancel_oc.journal, true);
  assert.equal(next.cancelacionPendiente, undefined);
  assert.equal(preconditions.length, 2);
  assert.equal(Legacy.plan({ ...input, order: next }).alreadyRecovered, true);
  delete input.inventory.Y.operaciones.cancel_oc;
  assert.throws(() => Legacy.plan(input));
});

async function approvalFixture(entries) {
  const state = {};
  function put(path, value) {
    const parts = path.split('/');
    const parent = parts.slice(0, -1).reduce((node, field) => node[field] ||= {}, state);
    parent[parts.at(-1)] = structuredClone(value);
  }
  const read = async path => structuredClone(path.split('/').reduce((value, field) => value?.[field], state) ?? null);
  for (const [path, value] of entries) {
    for (const [field, data] of Object.entries(Operational.plan(path, null, value, 'seed_operation'))) put(field, data);
  }
  const originals = Object.fromEntries(await Promise.all(Graph.roots.map(async root => [root, await read(root)])));
  const graph = await Graph.prepare(originals, { generation: 'fixture_split_recovery' });
  for (const [path, value] of Object.entries(graph.patch)) put(path, value);
  put('sv_operational_read_config', { schema: 1, ready: true });
  const authority = { role: 'admin', permissionRevision: 1, accessVersion: null };
  return { put, read, state, prepare: (plan, operationId) =>
    Approval.prepare({ ...plan, operationId, actorUid: 'admin', authority, stamp, read }) };
}

test('split emits valid scalar approval targets and stale coverage produces no approval', async () => {
  const input = splitFixture(), paths = Object.entries({ joint: input.joint, ...input.children })
    .map(([id, row]) => ['sisventas/listas_materiales/' + id, row]);
  const db = await approvalFixture(paths);
  input.joint = await db.read('sisventas/listas_materiales/joint');
  for (const id of ['A', 'B']) input.children[id] = await db.read('sisventas/listas_materiales/' + id);
  const revisionPath = Graph.ROOT + '/coverage/revision';
  input.coverageRevision = await db.read(revisionPath);
  const plan = Split.plan(input), before = structuredClone(db.state);
  const { approval } = await db.prepare(plan, input.operationId);
  const patch = Wire.buildPatch(approval);
  assert.equal(patch['sisventas/listas_materiales/A/splitBase/jointKey'], 'joint');
  assert.equal(patch['sisventas/listas_materiales/joint/_svReadRevision'], input.joint._svReadRevision + 1);
  assert.equal(Object.keys(patch).some(path => /^sisventas\/(?:inventario_operativo|ventas|ordenes)\//.test(path)), false);
  assert.deepEqual(db.state, before);
  db.put(revisionPath, input.coverageRevision + 1);
  const changed = structuredClone(db.state);
  await assert.rejects(() => db.prepare(plan, input.operationId));
  assert.deepEqual(db.state, changed);
});

test('receipt recovery scalar approval rejects a changed marker and never authorizes an inventory update', async () => {
  const input = receiptFixture(), order = 'sisventas/ordenes/' + input.orderKey;
  const db = await approvalFixture([[order, input.order], ['sisventas/inventario_operativo/prod', input.inventory.prod]]);
  input.order = await db.read(order);
  input.inventory.prod = await db.read('sisventas/inventario_operativo/prod');
  const plan = Legacy.plan(input), { approval } = await db.prepare(plan, 'recovery_operation');
  assert.equal(approval.targets.some(target => target.path.startsWith('sisventas/inventario_operativo/')), false);
  const marker = 'sisventas/inventario_operativo/prod/operaciones/' + input.operationId;
  db.put(marker, input.stamp);
  const before = structuredClone(db.state);
  await assert.rejects(() => db.prepare(plan, 'recovery_operation'));
  assert.deepEqual(db.state, before);
});

test('exterior application recovers only the final preparation after every exact sale has applied the original operation', () => {
  const operationId = 'list0-' + (stamp - 10);
  const snapshot = { version: 6, exteriorAppliedAt: stamp - 10, parameters: { usd: 1000 }, rows: [{ qty: 1 }] };
  const sale = { total: 100, subtotal: 90, descuento: 0, aplicacionExteriorId: operationId,
    items: [{ qty: 1, costoTotalCompra: 30 }], costoTotal: 30, margenPct: 20 };
  const input = { listKey: 'list0', operationId, stamp, coverageRevision: 1, sales: { sale0: sale },
    list: { estado: 'preparacion', ventaFbKey: 'sale0', aplicacionExteriorPendiente: {
      id: operationId, before: null, snapshot, changes: {}, steps: [{
        key: 'sale0', path: 'sisventas/ventas/sale0',
        baseline: { total: 100, subtotal: 90, descuento: 0 },
        changes: { items: structuredClone(sale.items), costoTotal: 30, margenPct: 20 }
      }]
    } } };
  const before = structuredClone(input), result = Legacy.finalizeExteriorApplication(input);
  assert.deepEqual(result.records.map(record => record.path), ['sisventas/listas_materiales/list0']);
  assert.deepEqual(result.records[0].after.simuladorParaguay, snapshot);
  assert.deepEqual(result.records[0].after.recuperacionesCompra[operationId].journal, input.list.aplicacionExteriorPendiente);
  assert.deepEqual(input, before);
  assert.equal(Legacy.finalizeExteriorApplication({ ...input, list: result.records[0].after }).alreadyRecovered, true);
  sale.items[0].costoTotalCompra++;
  assert.throws(() => Legacy.finalizeExteriorApplication(input), { code: 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' });
});

test('one-sale generation with a lost final ACK verifies both historical stock steps', () => {
  const listKey = 'list0', orderKey = 'plan_list0_supplier';
  const order = { fbKey: orderKey, estado: 'borrador', listaMaterialesId: listKey, origen: 'venta',
    ventaFbKey: 'sale0', numero: 'OC-F', generacionPendiente: true,
    items: [{ productoKey: 'P', cantidadOrdenada: 2 }] };
  const journal = { fecha: stamp - 40, estado: 'pendiente', ordenes: [order] };
  const operationId = Legacy.generationId(listKey, journal);
  const input = { listKey, operationId, stamp, coverageRevision: 7,
    list: { estado: 'ordenada', ventaFbKey: 'sale0', compraConfirmacion: journal, ordenesIds: [orderKey],
      simuladorParaguay: { rows: [{ productKey: 'P', existing: 1 }] } },
    sale: { compraEstado: 'ordenada', listaMaterialesId: listKey, ordenesCompraIds: [orderKey] },
    orders: { [orderKey]: { ...order, generacionPendiente: false } },
    inventory: { P: { operaciones: { ['compra_' + orderKey]: stamp - 20, ['existente_plan_' + listKey]: stamp - 30 } } } };
  const before = structuredClone(input), result = Legacy.finalizeGeneration(input);
  assert.deepEqual(result.records.map(record => record.path), ['sisventas/listas_materiales/list0']);
  const next = result.records[0].after;
  assert.equal(next.compraConfirmacion.estado, 'completa');
  assert.deepEqual(next.recuperacionesCompra[operationId].journal, journal);
  assert.deepEqual(input, before);
  assert.equal(Legacy.finalizeGeneration({ ...input, list: next }).alreadyRecovered, true);
  delete input.inventory.P.operaciones['existente_plan_' + listKey];
  assert.throws(() => Legacy.finalizeGeneration(input), { code: 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' });
});

test('legacy joint exterior cancellation finalizes only its parent after every sale and child already matches', () => {
  const listKey = 'joint0', ts = stamp - 10, operationId = listKey + '-' + ts, actor = 'admin anterior';
  const simulator = { version: 6, rows: [{ qty: 1 }] }, preAudit = [{ ts: ts - 1 }];
  const audit = [...preAudit, { fecha: '4/12/2026', ts, usuario: actor,
    accion: 'Preparación exterior eliminada; productos devueltos a proveedores locales' }];
  const sources = [{ listId: 'A', ventaFbKey: 'sale0' }, { listId: 'B', ventaFbKey: 'sale1' }];
  const children = {}, sales = {};
  const rootChanges = { estado: 'cancelada', exteriorCanceladoEn: ts, audit,
    simuladorParaguay: null, preparacionExteriorEliminada: { simulador: simulator, fecha: ts, usuario: actor } };
  const steps = sources.flatMap(source => {
    children[source.listId] = { estado: 'cancelada', ventaFbKey: source.ventaFbKey,
      exteriorCanceladoEn: ts, cancelacionExteriorAplicada: operationId };
    sales[source.ventaFbKey] = { costoTotal: 18, cancelacionExteriorAplicada: operationId };
    return [{ path: 'sisventas/listas_materiales/' + source.listId, changes: { estado: 'cancelada' } },
      { path: 'sisventas/ventas/' + source.ventaFbKey, changes: { costoTotal: 18 } }];
  });
  steps.push({ path: 'sisventas/listas_materiales/' + listKey, changes: rootChanges,
    baseline: { estado: 'preparacion', exteriorCanceladoEn: null, audit: preAudit,
      preparacionExteriorEliminada: null, simuladorParaguay: simulator } });
  const input = { listKey, operationId, stamp, coverageRevision: 4, children, sales, ordersByList: { joint0: {}, A: {}, B: {} },
    list: { origen: 'conjunta', estado: 'preparacion', sources, audit: preAudit, simuladorParaguay: simulator,
      cancelacionExteriorPendiente: { id: operationId, stamp: ts, actor, locks: ['A', 'B'], steps } } };
  const before = structuredClone(input), result = Legacy.finalizeJointExteriorCancellation(input);
  assert.deepEqual(result.records.map(record => record.path), ['sisventas/listas_materiales/joint0']);
  const next = result.records[0].after;
  assert.equal(next.estado, 'cancelada');
  assert.deepEqual(next.preparacionExteriorEliminada.simulador, simulator);
  assert.deepEqual(next.recuperacionesCompra[operationId].journal, input.list.cancelacionExteriorPendiente);
  assert.equal(Legacy.finalizeJointExteriorCancellation({ ...input, list: next }).alreadyRecovered, true);
  assert.deepEqual(input, before);
  sales.sale1.costoTotal++;
  assert.throws(() => Legacy.finalizeJointExteriorCancellation(input), { code: 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' });
});
