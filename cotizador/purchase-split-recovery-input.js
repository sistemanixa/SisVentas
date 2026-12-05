'use strict';

const Split = require('./purchase-preparation-split-plan');
const References = require('./purchase-split-reference-guard');
const Resolve = require('./commercial-models/purchase-split-model.v1');
const Recovery = require('./purchase-legacy-journal-recovery-plan');
const F = require('./sale-financial-dependencies-model');
const Graph = require('./sale-delete-target-index');
const Manifest = require('./purchase-scalar-manifest');
const KINDS = Object.freeze(['joint-split', 'materialize-split', 'recover-journal']);
const LIST = 'sisventas/listas_materiales/';
const ORDER = 'sisventas/ordenes/';
const STOCK = 'sisventas/inventario_operativo/';
const SALE = 'sisventas/ventas/';
const ID = /^[A-Za-z0-9_-]{1,120}$/;
const OP = /^[A-Za-z0-9_-]{8,120}$/;
const HASH = /^[a-f0-9]{64}$/;
const key = id => typeof id === 'string' && ID.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const fail = (message = 'La preparación o la operación de Compras cambió. Volvé a abrir el original.') =>
  Object.assign(Error(message), { code: 'SV_PURCHASE_SPLIT_RECOVERY_INPUT', statusCode: 409 });
const later = (cause) => Object.assign(Error('No se pudo consultar una fuente de Compras. Volvé a intentarlo.'), {
  code: 'SV_PURCHASE_SPLIT_RECOVERY_UNAVAILABLE', statusCode: 503, cause
});
const unresolved = () => Object.assign(Error('La operación original conserva pasos sin confirmar. Revisá esa misma operación antes de repetirla.'), {
  code: 'SV_PURCHASE_JOURNAL_REVIEW', statusCode: 409
});

function validInput(request) {
  const input = request?.input;
  if (request?.schema !== 1 || !KINDS.includes(request.kind) || !key(request.operationId) || !OP.test(request.operationId) ||
      !object(input) || typeof input.expectedHash !== 'string' || !HASH.test(input.expectedHash)) throw fail();
  const fields = Object.keys(input).sort().join(',');
  if (request.kind === 'recover-journal') {
    if (fields !== 'expectedHash,key,target' || !['list', 'order'].includes(input.target) || !key(input.key)) throw fail();
  } else {
    if (!key(input.listKey)) throw fail();
    if (request.kind === 'joint-split' && fields !== 'expectedHash,listKey') throw fail();
    if (request.kind === 'materialize-split' && (fields !== 'expectedHash,listKey,sourceOperation,sourceRevision' ||
      !key(input.sourceOperation) || !OP.test(input.sourceOperation) ||
      !Number.isSafeInteger(input.sourceRevision) || input.sourceRevision < 2)) throw fail();
  }
  return input;
}

function jointSources(list, keyOfList) {
  const sources = list?.sources;
  if (list?.origen !== 'conjunta' || !Array.isArray(sources) || sources.length < 2 || sources.length > 20 ||
      Object.keys(sources).length !== sources.length ||
      sources.some(row => !object(row) || !key(row.listId) || row.listId === keyOfList || !key(row.ventaFbKey)) ||
      new Set(sources.map(row => row.listId)).size !== sources.length ||
      new Set(sources.map(row => row.ventaFbKey)).size !== sources.length) throw unresolved();
  return sources;
}

function io(read, query) {
  const snapshots = new Map();
  let queried = false;
  async function call(fn, ...args) {
    let result;
    try { result = await fn(...args); } catch (cause) { throw later(cause); }
    if (result === undefined) throw later();
    return result;
  }
  async function get(path) {
    if (!snapshots.has(path)) snapshots.set(path, await call(read, path));
    return structuredClone(snapshots.get(path));
  }
  async function original(root, id) {
    if (!key(id)) throw fail();
    const row = await get(root + id);
    if (!object(row) || row.fbKey != null && row.fbKey !== id) throw unresolved();
    return row;
  }
  async function ordersFor(id) {
    if (!key(id) || typeof query !== 'function') throw unresolved();
    queried = true;
    const result = await call(query, ORDER.slice(0, -1), 'listaMaterialesId', id);
    if (result === null) return {};
    if (!object(result) || Object.keys(result).length > 101 ||
        Object.entries(result).some(([idOfOrder, row]) => !key(idOfOrder) || !object(row) ||
          row.listaMaterialesId !== id || row.fbKey != null && row.fbKey !== idOfOrder)) throw unresolved();
    return structuredClone(result);
  }
  async function records(root, ids) {
    if (!Array.isArray(ids) || ids.some(id => !key(id))) throw unresolved();
    const distinct = [...new Set(ids)];
    if (distinct.length > 100) throw unresolved();
    return Object.fromEntries(await Promise.all(distinct.map(async id => [id, await original(root, id)])));
  }
  async function graphPin(path, row) {
    const metaPath = Graph.recordPath(path) + '/sourceHash', expected = Graph.image(path, row).sourceHash;
    if (await get(metaPath) !== expected) throw unresolved();
    return { path: metaPath, present: true, value: expected };
  }
  async function assertQueries(revision) {
    if (queried && Graph.validateCoverage(await call(read, Graph.ROOT + '/coverage')).revision !== revision) throw unresolved();
  }
  return { get, original, ordersFor, records, graphPin, assertQueries };
}

async function plan({ request, read, query, actor, stamp }) {
  const input = validInput(request);
  if (!key(actor) || !Number.isSafeInteger(stamp) || stamp < 1 || typeof read !== 'function') throw fail();
  const source = io(read, query);
  const listKey = input.listKey || (input.target === 'list' ? input.key : null);
  const path = listKey ? LIST + listKey : ORDER + input.key;
  const original = await source.original(listKey ? LIST : ORDER, listKey || input.key);
  if (F.sourceDigest(original) !== input.expectedHash) throw fail();
  const coverage = Graph.validateCoverage(await source.get(Graph.ROOT + '/coverage'));
  Graph.validateConfig(await source.get(Graph.CONFIG), coverage);
  const pins = [{ path: Graph.ROOT + '/coverage/revision', present: true, value: coverage.revision }];
  const common = { stamp, coverageRevision: coverage.revision };
  let outcome;
  if (request.kind === 'joint-split') {
    const sources = jointSources(original, listKey);
    await References.check({ recordKey: listKey, record: original, read: source.get });
    const children = await source.records(LIST, sources.map(row => row.listId));
    const ordersByList = Object.fromEntries(await Promise.all([listKey, ...Object.keys(children)]
      .map(async id => [id, await source.ordersFor(id)])));
    const extras = original.simuladorParaguay?.extras;
    const hasExtras = Array.isArray(extras) && extras.length > 0;
    const stock = hasExtras ? await source.get(LIST + 'ST_' + request.operationId) : undefined;
    outcome = Split.plan({ ...common, jointKey: listKey, joint: original, children, ordersByList,
      stock, operationId: request.operationId, actor });
  } else if (request.kind === 'materialize-split') {
    await References.check({ recordKey: listKey, record: original, read: source.get });
    const reference = Resolve.validateBase(original.splitBase);
    if (reference.jointKey === listKey || reference.revision !== input.sourceRevision ||
        reference.operationId !== input.sourceOperation) throw fail();
    const joint = await source.original(LIST, reference.jointKey);
    pins.push(await source.graphPin(LIST + reference.jointKey, joint));
    outcome = Split.materialize({ ...common, childKey: listKey, child: original, joint, expected: [
      { path, revision: original._svReadRevision, operation: original._svReadOperation },
      { path: LIST + reference.jointKey, revision: input.sourceRevision, operation: input.sourceOperation }
    ] });
  } else {
    try {
      outcome = listKey
        ? await recoverList(source, listKey, original, common)
        : await recoverOrder(source, input.key, original, common);
    } catch (error) {
      if (error?.code === 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' || error?.name === 'Error' && !error.code) throw unresolved();
      throw error;
    }
  }
  if (!outcome.records.length) throw unresolved();
  if(request.kind==='recover-journal')require('./commercial-models/purchase-legacy-journal-shape.v1').validateRecords(outcome.records);
  const preconditions = new Map();
  for (const condition of [...pins, ...outcome.preconditions]) {
    const value = preconditions.get(condition.path);
    if (value && F.digest(value) !== F.digest(condition)) throw unresolved();
    if (F.digest(await source.get(condition.path)) !== F.digest(condition.present ? condition.value : null)) throw unresolved();
    preconditions.set(condition.path, condition);
  }
  const conditions = [...preconditions.values()];
  await source.assertQueries(coverage.revision);
  Manifest.conditions(conditions, 4096);
  return { purpose: outcome.purpose, records: outcome.records, preconditions: conditions };
}

async function recoverOrder(source, orderKey, order, common) {
  if (order.generacionPendiente || order.recepcionPendiente && order.cancelacionPendiente) throw unresolved();
  const pending = order.recepcionPendiente;
  const cancellation = order.cancelacionPendiente === true;
  if (!object(pending) && !cancellation) throw unresolved();
  const action = cancellation ? 'cancellation' : 'receipt', operationId = cancellation ? 'cancel_' + orderKey : pending.id;
  if (!cancellation && !Array.isArray(pending.movements)) throw unresolved();
  const items = cancellation ? order.items : pending.movements.map(row => row?.item);
  if (!Array.isArray(items) || !items.length || items.length > 100 || !key(operationId)) throw unresolved();
  const inventory = await source.records(STOCK, items.map(item => item?.productoKey));
  const sale = !cancellation && order.ventaFbKey ? await source.original(SALE, order.ventaFbKey) : null;
  const list = !cancellation && order.listaMaterialesId ? await source.original(LIST, order.listaMaterialesId) : null;
  const relatedOrders = list ? await source.ordersFor(order.listaMaterialesId) : undefined;
  if (list) await References.check({ recordKey: order.listaMaterialesId, record: list, read: source.get });
  const input={ ...common, action, orderKey, order, operationId, inventory, sale, list, relatedOrders };
  try { return Recovery.plan(input); }
  catch(error) {
    if(error?.code!=='SV_PURCHASE_LEGACY_JOURNAL_REVIEW')throw error;
    return require('./purchase-legacy-partial-recovery-plan').plan(input);
  }
}

async function recoverList(source, listKey, list, common) {
  await References.check({ recordKey: listKey, record: list, read: source.get });
  const pending = [list.aplicacionExteriorPendiente, list.cancelacionExteriorPendiente,
    list.compraConfirmacion?.estado === 'pendiente'].filter(Boolean);
  if (pending.length !== 1) throw unresolved();
  if (list.aplicacionExteriorPendiente) {
    const sales = list.origen === 'stock_paraguay' ? {} : await source.records(SALE, list.origen === 'conjunta'
      ? jointSources(list, listKey).map(row => row.ventaFbKey) : [list.ventaFbKey]);
    return Recovery.finalizeExteriorApplication({ ...common, listKey, list, sales, operationId: list.aplicacionExteriorPendiente.id });
  }
  if (list.cancelacionExteriorPendiente) {
    if (list.origen !== 'conjunta') {
      const sale = await source.original(SALE, list.ventaFbKey), orders = await source.ordersFor(listKey);
      return Recovery.finalizeSingleExteriorCancellation({ ...common, listKey, list, sale, orders,
        operationId: list.cancelacionExteriorPendiente.id });
    }
    const sources = jointSources(list, listKey);
    const children = await source.records(LIST, sources.map(row => row.listId));
    const sales = await source.records(SALE, sources.map(row => row.ventaFbKey));
    const ordersByList = Object.fromEntries(await Promise.all([listKey, ...Object.keys(children)]
      .map(async id => [id, await source.ordersFor(id)])));
    return Recovery.finalizeJointExteriorCancellation({ ...common, listKey, list, children, sales, ordersByList,
      operationId: list.cancelacionExteriorPendiente.id });
  }
  const planned = list.compraConfirmacion.ordenes, stockOnly = list.origen === 'stock_paraguay';
  const rows = list.simuladorParaguay?.rows ?? (stockOnly ? [] : undefined);
  if (!Array.isArray(planned) || planned.length > 100 ||
      planned.some(order => !Array.isArray(order?.items) || order.items.length > 100) ||
      !Array.isArray(rows) || rows.length > 100) throw unresolved();
  const orders = await source.ordersFor(listKey);
  let sale = null, children = {}, sales = {};
  if (list.origen === 'conjunta') {
    const sources = jointSources(list, listKey);
    children = await source.records(LIST, sources.map(row => row.listId));
    sales = await source.records(SALE, sources.map(row => row.ventaFbKey));
  } else if (!stockOnly) {
    sale = await source.original(SALE, list.ventaFbKey);
  }
  const inventory = await source.records(STOCK, [
    ...planned.flatMap(row => row.items.map(item => item?.productoKey)),
    ...rows.filter(row => row?.existing > 0).map(row => row.productKey)
  ]);
  return Recovery.finalizeGeneration({ ...common, listKey, list, sale, sales, children, orders, inventory,
    operationId: Recovery.generationId(listKey, list.compraConfirmacion) });
}

module.exports = Object.freeze({ KINDS, validInput, plan, protectOrigin: References.protect });
