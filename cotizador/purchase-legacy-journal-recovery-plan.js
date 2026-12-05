'use strict';

const { isDeepStrictEqual: same } = require('node:util');
const Costs = require('./commercial-models/purchase-receipt-costs.v1');
const Money = require('./commercial-models/commercial-money.v1');
const Financial = require('./sale-financial-dependencies-model');
const Graph = require('./sale-delete-target-index');
const ORDER = 'sisventas/ordenes/';
const STOCK = 'sisventas/inventario_operativo/';
const SALES = 'sisventas/ventas/';
const LISTS = 'sisventas/listas_materiales/';
const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const timestamp = value => Number.isSafeInteger(value) && value > 0;
const amount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const fail = () => Object.assign(Error('La operación histórica conserva pasos pendientes o evidencia insuficiente. Revisá la misma operación.'), {
  code: 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW', statusCode: 409
});
const evidence = (path, value) => ({ path, present: true, value });
const result = (records, preconditions, alreadyRecovered = false) => ({
  purpose: 'purchase-order', records, preconditions, alreadyRecovered
});

function archive(order, next, id, action, journal, stamp) {
  const prior = order.recuperacionesCompra;
  if (prior != null && !object(prior) || Object.hasOwn(prior || {}, id)) throw fail();
  next.recuperacionesCompra = {
    ...structuredClone(prior || {}), [id]: { schema: 1, action, journal: structuredClone(journal), recuperadoEn: stamp }
  };
}

function receipt({ orderKey, order, operationId, inventory, sale, stamp, list, relatedOrders, coverageRevision }) {
  const journal = order.recepcionPendiente;
  if (!object(journal) || journal.id !== operationId || !/^r_\d+_[a-z0-9]+$/.test(operationId) ||
      !timestamp(journal.ts) || journal.ts > stamp || !date(journal.fecha) ||
      typeof journal.usuario !== 'string' || !journal.usuario.trim() || !Array.isArray(journal.movements) ||
      !journal.movements.length || journal.movements.length > 100 || order.cancelacionPendiente ||
      !['borrador', 'enviada', 'recepcion_parcial'].includes(order.estado)) throw fail();
  const linked = order.ventaFbKey;
  if (order.ventaId && !linked || linked && (!key(linked) || !object(sale) || !Array.isArray(sale.items) ||
      sale.eliminado || sale.anulado || sale.anulada || !timestamp(sale.recepcionesAplicadas?.[operationId]) ||
      sale.recepcionesAplicadas[operationId] < journal.ts)) throw fail();
  if (linked && order.listaMaterialesId && sale.ordenesCompraIds &&
      !Object.values(sale.ordenesCompraIds).includes(orderKey)) throw fail();

  const next = structuredClone(order), received = [], rows = new Set(), saleRows = new Set(), products = new Map();
  const preconditions = [];
  for (const movement of journal.movements) {
    const { index, item: snapshot, qty, proveedor, proveedorKey, costoUnitarioReal: unitCost } = movement || {};
    const before = order.items[index];
    if (!Number.isSafeInteger(index) || index < 0 || rows.has(index) || !object(before) || !same(before, snapshot) ||
        !amount(qty) || qty === 0 || !amount(unitCost) || unitCost === 0 ||
        typeof proveedor !== 'string' || !proveedor.trim() || !key(proveedorKey)) throw fail();
    rows.add(index);
    const ordered = before.cantidadOrdenada ?? before.cantidad, priorQty = before.cantidadRecibida ?? 0;
    const priorCostQty = before.cantidadCostoReal ?? priorQty, priorCost = before.costoRealAcumulado ?? 0;
    const budget = before.costoUnitarioPresupuestado ?? before.costoUnitario;
    const product = before.productoKey;
    if (!key(product) || typeof before.codigo !== 'string' || !before.codigo ||
        ![ordered, priorQty, priorCostQty, priorCost, budget].every(amount) ||
        priorCostQty !== priorQty || Money.quantitySum([priorQty, qty]) > ordered) throw fail();
    if (linked) {
      const saleIndex = Costs.resolve(sale.items, before), sold = sale.items[saleIndex];
      if (saleRows.has(saleIndex) || !amount(sold.cantidadCompraReal) || sold.cantidadCompraReal < qty ||
          !amount(sold.costoRealCompraAcumulado) || sold.costoRealCompraAcumulado < qty * unitCost) throw fail();
      saleRows.add(saleIndex);
    }
    products.set(product, (products.get(product) || 0) + qty);
    const accumulated = priorCost + qty * unitCost, totalQty = Money.quantitySum([priorQty, qty]);
    Object.assign(next.items[index], {
      cantidadRecibida: totalQty, cantidadCostoReal: totalQty, costoRealAcumulado: accumulated,
      costoUnitarioPresupuestado: budget, ultimoCostoReal: unitCost, costoUnitarioReal: accumulated / totalQty,
      proveedorFinal: proveedor, proveedorFinalKey: proveedorKey
    });
    received.push({ codigo: before.codigo, cantidad: qty, proveedor, proveedorKey,
      costoUnitarioReal: unitCost, costoUnitarioPresupuestado: budget });
  }
  for (const product of products.keys()) {
    if (inventory[product]?.operaciones?.[operationId] !== journal.ts) throw fail();
    preconditions.push(evidence(STOCK + product + '/operaciones/' + operationId, journal.ts));
  }
  if (linked) {
    preconditions.push(evidence(SALES + linked + '/recepcionesAplicadas/' + operationId, sale.recepcionesAplicadas[operationId]));
    preconditions.push(evidence(Graph.recordPath(SALES + linked) + '/sourceHash', Financial.sourceDigest(sale)));
  }

  const totals = next.items.reduce((out, item) => {
    const ordered = item?.cantidadOrdenada ?? item?.cantidad, qty = item?.cantidadRecibida ?? 0;
    const cost = item?.costoRealAcumulado ?? (qty === 0 ? 0 : undefined);
    const budget = item?.costoUnitarioPresupuestado ?? item?.costoUnitario;
    if (![ordered, qty, cost, budget].every(amount) || qty > ordered ||
        (item.cantidadCostoReal ?? qty) !== qty) throw fail();
    return { complete: out.complete && qty === ordered, real: out.real + cost, budget: out.budget + qty * budget };
  }, { complete: true, real: 0, budget: 0 });
  if (![totals.real, totals.budget].every(amount)) throw fail();
  next.recepciones = [...(next.recepciones || []), {
    id: operationId, fecha: journal.fecha, ts: journal.ts, usuario: journal.usuario, items: received
  }];
  next.estado = totals.complete ? 'recibida' : 'recepcion_parcial';
  next.recibidoEn = stamp;
  next.totalRealRecibido = totals.real;
  next.totalPresupuestadoRecibido = totals.budget;
  next.diferenciaCompra = totals.budget - totals.real;
  next.proveedorFinalResumen = [...new Set(next.items.map(row => row.proveedorFinal || next.proveedor).filter(Boolean))].join(' · ');
  archive(order, next, operationId, 'receipt', journal, stamp);
  delete next.recepcionPendiente;
  const records = [{ path: ORDER + orderKey, before: structuredClone(order), after: next }];
  if (totals.complete && order.listaMaterialesId) {
    const listKey = order.listaMaterialesId;
    if (!key(listKey) || !object(list) || list.splitBase || !['ordenada', 'recibida'].includes(list.estado) ||
        !object(relatedOrders) || !same(relatedOrders[orderKey], order) ||
        !timestamp(coverageRevision)) throw fail();
    const siblings = Object.entries(relatedOrders).filter(([id]) => id !== orderKey);
    if (siblings.length > 100 || siblings.some(([id, row]) => !key(id) || row?.listaMaterialesId !== listKey)) throw fail();
    preconditions.push(evidence(Graph.ROOT + '/coverage/revision', coverageRevision));
    for (const [id, row] of siblings) {
      preconditions.push(evidence(Graph.recordPath(ORDER + id) + '/sourceHash', Financial.sourceDigest(row)));
    }
    if (list.estado !== 'recibida' && siblings.every(([, row]) =>
      ['recibida', 'cancelada'].includes(row.estado) && !row.recepcionPendiente && !row.cancelacionPendiente)) {
      records.push({ path: LISTS + listKey, before: structuredClone(list), after: { ...structuredClone(list), estado: 'recibida', recibidaEn: stamp } });
    }
  }
  return result(records, preconditions);
}

function cancellation({ orderKey, order, operationId, inventory, stamp }) {
  if (operationId !== 'cancel_' + orderKey || order.cancelacionPendiente !== true ||
      order.estado !== 'cancelada' || order.recepcionPendiente) throw fail();
  const preconditions = [];
  const products = new Set(order.items.map(item => item?.productoKey));
  for (const product of products) {
    const marker = inventory[product]?.operaciones?.[operationId];
    if (!key(product) || !timestamp(marker) || marker > stamp) throw fail();
    preconditions.push(evidence(STOCK + product + '/operaciones/' + operationId, marker));
  }
  const next = structuredClone(order);
  archive(order, next, operationId, 'cancellation', order.cancelacionPendiente, stamp);
  delete next.cancelacionPendiente;
  return result([{ path: ORDER + orderKey, before: structuredClone(order), after: next }], preconditions);
}

function plan(input) {
  const { orderKey, order, operationId, inventory, stamp, action } = input;
  if (!key(orderKey) || !key(operationId) || !object(order) || order.fbKey != null && order.fbKey !== orderKey ||
      !object(inventory) || !timestamp(stamp) || !Array.isArray(order.items) || !order.items.length ||
      order.items.length > 100 || order.generacionPendiente || !['receipt', 'cancellation'].includes(action) ||
      order.recepciones != null && !Array.isArray(order.recepciones)) throw fail();
  const previous = order.recuperacionesCompra?.[operationId];
  const count = (order.recepciones || []).filter(entry => entry?.id === operationId).length;
  if (previous?.schema === 1 && previous.action === action && timestamp(previous.recuperadoEn) &&
      !order.recepcionPendiente && !order.cancelacionPendiente &&
      (action === 'receipt' ? count === 1 && previous.journal?.id === operationId :
        order.estado === 'cancelada' && operationId === 'cancel_' + orderKey && previous.journal === true)) {
    return result([], [], true);
  }
  if (previous || count) throw fail();
  return action === 'receipt' ? receipt(input) : cancellation(input);
}

// Legacy exterior application already committed each sale independently.
// Only finalize the preparation when each original still proves that commit.
function finalizeExteriorApplication({ listKey, list, sales, operationId, stamp, coverageRevision }) {
  if (!key(listKey) || !key(operationId) || !object(list) || !object(sales) || !timestamp(stamp) ||
      !timestamp(coverageRevision) || list.compraConjuntaId || list.splitBase || list.splitManifest ||
      list.cancelacionExteriorPendiente || list.cancelacionExteriorBloqueo || list.compraConfirmacion ||
      list.stockExistenteReservado || list.exteriorCanceladoEn || list.desagrupada ||
      Object.keys(list.ordenesIds || {}).length || !['preparacion', 'borrador'].includes(list.estado)) throw fail();
  const stockOnly = list.origen === 'stock_paraguay';
  if (stockOnly && ([list.ventaFbKey, list.ventaId].some(value => value != null && value !== '') ||
      list.sources != null && (!Array.isArray(list.sources) || list.sources.length !== 0 || Object.keys(list.sources).length !== 0))) throw fail();
  const journal = list.aplicacionExteriorPendiente, previous = list.recuperacionesCompra?.[operationId];
  if (!journal && list.aplicacionExteriorId === operationId && previous?.schema === 1 &&
      previous.action === 'exterior-application' && previous.journal?.id === operationId &&
      timestamp(previous.recuperadoEn)) return { ...result([], [], true), purpose: 'purchase-costs' };
  const snapshot = journal?.snapshot;
  // RTDB omits empty arrays. Only a stock preparation with no sale destinations
  // can prove that absent sale steps/rows are empty; archive the original RAW.
  const steps = stockOnly && object(journal) && !Object.hasOwn(journal, 'steps') ? [] : journal?.steps;
  const rows = stockOnly && object(snapshot) && !Object.hasOwn(snapshot, 'rows') ? [] : snapshot?.rows;
  if (!object(journal) || journal.id !== operationId || previous || !object(snapshot) ||
      ![5, 6].includes(snapshot.version) || !timestamp(snapshot.exteriorAppliedAt) || snapshot.exteriorAppliedAt > stamp ||
      operationId !== listKey + '-' + snapshot.exteriorAppliedAt ||
      !same(Financial.normalizeRtdb(journal.before ?? null), Financial.normalizeRtdb(list.simuladorParaguay ?? null)) ||
      !Array.isArray(steps) || Object.keys(steps).length !== steps.length || !object(journal.changes) || !object(snapshot.parameters) ||
      !Array.isArray(rows) || rows.length > 100 || stockOnly && rows.length !== 0 || Object.keys(rows).length !== rows.length ||
      snapshot.extras != null && (!Array.isArray(snapshot.extras) || snapshot.extras.length > 100)) throw fail();
  for (const [path, value] of Object.entries(journal.changes)) {
    if (!path.startsWith('comprobantesCompra/')) continue;
    const document = path.slice('comprobantesCompra/'.length);
    if (!key(document) || !same(value ?? null, list.comprobantesCompra?.[document] ?? null)) throw fail();
  }

  const sources = stockOnly ? [] : list.origen === 'conjunta' ? list.sources : [{ listId: listKey, ventaFbKey: list.ventaFbKey }];
  if (!Array.isArray(sources) || !stockOnly && sources.length < 1 || sources.length > 20 ||
      sources.some(source => !key(source?.ventaFbKey) || !key(source.listId)) ||
      new Set(sources.map(source => source.ventaFbKey)).size !== sources.length ||
      list.origen === 'conjunta' && sources.length < 2 || steps.length !== sources.length ||
      Object.keys(sales).length !== sources.length) throw fail();
  const preconditions = [evidence(Graph.ROOT + '/coverage/revision', coverageRevision)];
  for (const source of sources) {
    const saleKey = source.ventaFbKey, path = SALES + saleKey, sale = sales[saleKey];
    const matches = journal.steps.filter(step => step?.key === saleKey && step.path === path);
    const step = matches[0];
    if (matches.length !== 1 || !object(sale) || sale.aplicacionExteriorId !== operationId ||
        sale.listaMaterialesId && sale.listaMaterialesId !== source.listId ||
        sale.eliminado || sale.anulado || sale.anulada || !object(step.baseline) ||
        !object(step.changes) || Object.keys(step.changes).sort().join(',') !== 'costoTotal,items,margenPct' ||
        !Array.isArray(sale.items) || !same(step.changes.items, sale.items) ||
        !amount(sale.costoTotal) || !Number.isFinite(sale.margenPct) ||
        step.changes.costoTotal !== sale.costoTotal || step.changes.margenPct !== sale.margenPct ||
        ['descuento', 'subtotal', 'total'].some(field => !same(step.baseline[field], sale[field] ?? null))) throw fail();
    preconditions.push(evidence(path + '/aplicacionExteriorId', operationId));
    preconditions.push(evidence(Graph.recordPath(path) + '/sourceHash', Financial.sourceDigest(sale)));
  }
  const next = { ...structuredClone(list), estado: 'preparacion', simuladorParaguay: structuredClone(snapshot),
    aplicacionExteriorId: operationId };
  archive(list, next, operationId, 'exterior-application', journal, stamp);
  delete next.aplicacionExteriorPendiente;
  return { ...result([{ path: LISTS + listKey, before: structuredClone(list), after: next }], preconditions),
    purpose: 'purchase-costs' };
}

function generationId(listKey, journal) {
  if (!key(listKey) || !object(journal) || !timestamp(journal.fecha) || !Array.isArray(journal.ordenes)) throw fail();
  return 'legacy_generation_' + Financial.digest({ listKey, fecha: journal.fecha, ordenes: journal.ordenes });
}

// Handles the final acknowledgement only. All physical effects and links
// must already be present in the legacy writer's own records.
function finalizeGeneration({ listKey, list, sale, sales = {}, children = {}, orders, inventory, operationId, stamp, coverageRevision }) {
  if (!key(listKey) || !object(list) || list.compraConjuntaId ||
      list.splitBase || list.splitManifest || list.aplicacionExteriorPendiente || list.cancelacionExteriorPendiente ||
      !object(sales) || !object(children) || !object(orders) || !object(inventory) || !timestamp(stamp) ||
      !timestamp(coverageRevision)) throw fail();
  const joint = list.origen === 'conjunta', stockOnly = list.origen === 'stock_paraguay';
  const links = joint ? list.sources : stockOnly ? [] : [{ listId: listKey, ventaFbKey: list.ventaFbKey }];
  if (!Array.isArray(links) || joint && (links.length < 2 || links.length > 20) ||
      links.some(link => !key(link?.listId) || !key(link.ventaFbKey) || joint && link.listId === listKey) ||
      new Set(links.map(link => link.listId)).size !== links.length ||
      new Set(links.map(link => link.ventaFbKey)).size !== links.length || stockOnly && (list.ventaFbKey || list.ventaId) ||
      joint && (Object.keys(children).length !== links.length || Object.keys(sales).length !== links.length)) throw fail();
  const sourceByList = new Map(links.map(link => [link.listId, link.ventaFbKey]));
  const saleOrdersByList = new Map(links.map(link => [link.listId, []]));
  const journal = list.compraConfirmacion, legacyId = generationId(listKey, journal);
  if (legacyId !== operationId || journal.fecha > stamp || journal.ordenes.length < 1 ||
      journal.ordenes.length > 100 || list.estado !== 'ordenada' || !Array.isArray(list.ordenesIds)) throw fail();
  const previous = list.recuperacionesCompra?.[legacyId];
  if (journal.estado === 'completa' && previous?.schema === 1 && previous.action === 'generation' &&
      previous.journal?.estado === 'pendiente' && generationId(listKey, previous.journal) === legacyId &&
      timestamp(previous.recuperadoEn)) return result([], [], true);
  if (journal.estado !== 'pendiente' || previous) throw fail();
  const ids = journal.ordenes.map(order => order?.fbKey);
  if (ids.some(id => !key(id) || !id.startsWith('plan_')) || new Set(ids).size !== ids.length ||
      !same(ids, list.ordenesIds) || Object.keys(orders).length !== ids.length) throw fail();
  const preconditions = [evidence(Graph.ROOT + '/coverage/revision', coverageRevision)];
  const stockMarkers = new Map();
  for (const planned of journal.ordenes) {
    const id = planned.fbKey, actual = orders[id];
    const childKey = joint ? actual?.listaOrigenId : listKey;
    const saleKey = sourceByList.get(childKey);
    if (!object(actual) || actual.generacionPendiente !== false || actual.estado !== 'borrador' ||
        actual.recepcionPendiente || actual.cancelacionPendiente || actual.listaMaterialesId !== listKey ||
        actual.numero !== planned.numero || actual.origen !== planned.origen ||
        !['venta', 'extra_stock'].includes(actual.origen) ||
        (actual.ventaFbKey ?? '') !== (planned.ventaFbKey ?? '') ||
        (actual.listaOrigenId ?? '') !== (planned.listaOrigenId ?? '') ||
        (actual.ventaFbKey ?? '') !== (actual.origen === 'venta' ? saleKey : '') ||
        actual.origen === 'venta' && !saleKey ||
        actual.origen === 'extra_stock' && joint && actual.listaOrigenId ||
        !Array.isArray(actual.items) || !actual.items.length || actual.items.length > 100 ||
        !same(actual.items, planned.items)) throw fail();
    if (actual.origen === 'venta') saleOrdersByList.get(childKey).push(id);
    preconditions.push(evidence(Graph.recordPath(ORDER + id) + '/sourceHash', Financial.sourceDigest(actual)));
    for (const item of actual.items) {
      if (!key(item?.productoKey)) throw fail();
      stockMarkers.set(STOCK + item.productoKey + '/operaciones/compra_' + id,
        inventory[item.productoKey]?.operaciones?.['compra_' + id]);
    }
  }
  const sources = list.simuladorParaguay?.rows ?? (stockOnly ? [] : undefined);
  if (!Array.isArray(sources) || sources.length > 100 || sources.some(row => !object(row) ||
      row.existing !== undefined && !amount(row.existing))) throw fail();
  for (const row of sources.filter(row => row.existing > 0)) {
    const childKey = joint ? row.sourceListId : listKey;
    if (!key(row.productKey) || !sourceByList.has(childKey)) throw fail();
    const marker = 'existente_plan_' + (joint ? (listKey + '_' + childKey).slice(0, 120) : listKey);
    stockMarkers.set(STOCK + row.productKey + '/operaciones/' + marker, inventory[row.productKey]?.operaciones?.[marker]);
  }
  for (const { listId, ventaFbKey } of links) {
    const sold = joint ? sales[ventaFbKey] : sale;
    const linkedOrders = saleOrdersByList.get(listId), child = joint ? children[listId] : list;
    if (!object(sold) || sold.anulada || sold.anulado || sold.eliminado ||
        sold.listaMaterialesId && sold.listaMaterialesId !== listId ||
        sold.compraEstado !== ((joint ? linkedOrders.length : ids.length) ? 'ordenada' : 'stock_reservado') ||
        !same(linkedOrders, sold.ordenesCompraIds ?? []) ||
        joint && (!object(child) || child.ventaFbKey !== ventaFbKey || child.compraConjuntaId !== listKey ||
          child.estado !== (linkedOrders.length ? 'ordenada' : 'cerrada') || !same(linkedOrders, child.ordenesIds ?? []))) throw fail();
    preconditions.push(evidence(Graph.recordPath(SALES + ventaFbKey) + '/sourceHash', Financial.sourceDigest(sold)));
    if (joint) preconditions.push(evidence(Graph.recordPath(LISTS + listId) + '/sourceHash', Financial.sourceDigest(child)));
  }
  if ([...stockMarkers.values()].some(value => !timestamp(value) || value < journal.fecha || value > stamp)) throw fail();
  for (const [path, value] of stockMarkers) preconditions.push(evidence(path, value));
  const next = { ...structuredClone(list), compraConfirmacion: { ...structuredClone(journal), estado: 'completa' } };
  archive(list, next, legacyId, 'generation', journal, stamp);
  return result([{ path: LISTS + listKey, before: structuredClone(list), after: next }], preconditions);
}

function finalizeJointExteriorCancellation({ listKey, list, children, sales, ordersByList, operationId, stamp, coverageRevision }) {
  if (!key(listKey) || !key(operationId) || list?.origen !== 'conjunta' || !object(children) || !object(sales) ||
      !object(ordersByList) || !timestamp(stamp) || !timestamp(coverageRevision) || list.compraConjuntaId ||
      list.splitBase || list.splitManifest || list.compraConfirmacion || list.stockExistenteReservado ||
      list.aplicacionExteriorPendiente || list.cancelacionExteriorBloqueo || Object.keys(list.ordenesIds || {}).length) throw fail();
  const journal = list.cancelacionExteriorPendiente, previous = list.recuperacionesCompra?.[operationId];
  if (!journal && list.estado === 'cancelada' && list.cancelacionExteriorAplicada === operationId &&
      previous?.schema === 1 && previous.action === 'exterior-cancellation' &&
      previous.journal?.id === operationId && timestamp(previous.recuperadoEn)) {
    return { ...result([], [], true), purpose: 'purchase-costs' };
  }
  const sources = list.sources;
  if (!object(journal) || journal.id !== operationId || previous || !timestamp(journal.stamp) ||
      journal.stamp > stamp || operationId !== listKey + '-' + journal.stamp ||
      typeof journal.actor !== 'string' || !journal.actor.trim() || !Array.isArray(journal.steps) ||
      !Array.isArray(journal.locks) || !Array.isArray(sources) || sources.length < 2 || sources.length > 20 ||
      sources.some(source => !key(source?.listId) || source.listId === listKey || !key(source.ventaFbKey)) ||
      new Set(sources.map(source => source.listId)).size !== sources.length ||
      new Set(sources.map(source => source.ventaFbKey)).size !== sources.length ||
      journal.steps.length !== 1 + sources.length * 2 || journal.locks.length !== sources.length ||
      Object.keys(children).length !== sources.length || Object.keys(sales).length !== sources.length ||
      Object.keys(ordersByList).length !== sources.length + 1 ||
      !['borrador', 'preparacion'].includes(list.estado) || list.exteriorCanceladoEn || list.desagrupada) throw fail();
  const indexed = new Map(journal.steps.map(step => [step?.path, step]));
  if (indexed.size !== journal.steps.length || [listKey, ...sources.map(source => source.listId)]
    .some(id => !Object.hasOwn(ordersByList, id) || !object(ordersByList[id]) || Object.keys(ordersByList[id]).length)) throw fail();
  const preconditions = [evidence(Graph.ROOT + '/coverage/revision', coverageRevision)];
  function verifyApplied(path, row) {
    const step = indexed.get(path);
    if (!object(step?.changes) || !Object.keys(step.changes).length || !object(row) ||
        row.cancelacionExteriorAplicada !== operationId || Object.entries(step.changes)
          .some(([field, value]) => !same(row[field] ?? null, value))) throw fail();
    preconditions.push(evidence(Graph.recordPath(path) + '/sourceHash', Financial.sourceDigest(row)));
  }
  for (const source of sources) {
    const child = children[source.listId], sale = sales[source.ventaFbKey];
    if (!journal.locks.includes(source.listId) || child?.estado !== 'cancelada' || child.compraConjuntaId ||
        child.cancelacionExteriorBloqueo || child.exteriorCanceladoEn !== journal.stamp ||
        child.ventaFbKey !== source.ventaFbKey || sale?.anulada || sale?.anulado || sale?.eliminado ||
        sale?.listaMaterialesId && sale.listaMaterialesId !== source.listId) throw fail();
    verifyApplied(LISTS + source.listId, child);
    verifyApplied(SALES + source.ventaFbKey, sale);
  }
  const rootPath = LISTS + listKey, root = indexed.get(rootPath);
  const allowed = ['audit', 'estado', 'exteriorCanceladoEn', 'preparacionExteriorEliminada', 'simuladorParaguay'];
  const priorAudit = Array.isArray(list.audit) ? list.audit : Object.values(list.audit || {});
  const audit = root?.changes?.audit, last = Array.isArray(audit) ? audit.at(-1) : null;
  const archived = { simulador: list.simuladorParaguay ?? null, fecha: journal.stamp, usuario: journal.actor };
  if (!object(root?.baseline) || !object(root?.changes) || Object.keys(root.changes).some(field => !allowed.includes(field)) ||
      Object.keys(root.changes).sort().join(',') !== Object.keys(root.baseline).sort().join(',') ||
      Object.entries(root.baseline).some(([field, value]) => !same(list[field] ?? null, value)) ||
      root.changes.estado !== 'cancelada' || root.changes.exteriorCanceladoEn !== journal.stamp ||
      root.changes.simuladorParaguay != null ||
      !same(Financial.normalizeRtdb(root.changes.preparacionExteriorEliminada ?? null), Financial.normalizeRtdb(archived)) ||
      !Array.isArray(audit) || !same(audit.slice(0, -1), priorAudit) || last?.ts !== journal.stamp || last.usuario !== journal.actor ||
      last.accion !== 'Preparación exterior eliminada; productos devueltos a proveedores locales' ||
      typeof last.fecha !== 'string' || Object.keys(last).sort().join(',') !== 'accion,fecha,ts,usuario') throw fail();
  const next = { ...structuredClone(list), estado: 'cancelada', exteriorCanceladoEn: journal.stamp,
    preparacionExteriorEliminada: structuredClone(archived), audit: structuredClone(audit), cancelacionExteriorAplicada: operationId };
  archive(list, next, operationId, 'exterior-cancellation', journal, stamp);
  delete next.simuladorParaguay;
  delete next.cancelacionExteriorPendiente;
  return { ...result([{ path: rootPath, before: structuredClone(list), after: next }], preconditions), purpose: 'purchase-costs' };
}

function finalizeSingleExteriorCancellation({ listKey, list, sale, orders, operationId, stamp, coverageRevision }) {
  if (!key(listKey) || !key(operationId) || !object(list) || !key(list.ventaFbKey) || list.origen === 'conjunta' ||
      list.compraConjuntaId || list.splitBase || list.splitManifest || list.compraConfirmacion ||
      list.stockExistenteReservado || list.aplicacionExteriorPendiente || list.cancelacionExteriorBloqueo ||
      Object.keys(list.ordenesIds || {}).length || !object(orders) || Object.keys(orders).length ||
      !timestamp(stamp) || !timestamp(coverageRevision) || !object(sale) || sale.eliminado || sale.anulada ||
      sale.anulado || sale.listaMaterialesId && sale.listaMaterialesId !== listKey) throw fail();
  const journal = list.cancelacionExteriorPendiente, previous = list.recuperacionesCompra?.[operationId];
  if (!journal && list.estado === 'cancelada' && list.cancelacionExteriorAplicada === operationId &&
      previous?.schema === 1 && previous.action === 'exterior-cancellation' && previous.journal?.id === operationId &&
      timestamp(previous.recuperadoEn)) return { ...result([], [], true), purpose: 'purchase-costs' };
  if (!object(journal) || journal.id !== operationId || previous || !timestamp(journal.stamp) ||
      journal.stamp > stamp || operationId !== listKey + '-' + journal.stamp || sale.cancelacionExteriorAplicada !== operationId ||
      typeof journal.actor !== 'string' || !journal.actor.trim() || !Array.isArray(journal.steps) ||
      journal.steps.length !== 2 || journal.locks != null && (!Array.isArray(journal.locks) || journal.locks.length !== 0) ||
      !['preparacion', 'borrador'].includes(list.estado) || list.exteriorCanceladoEn || list.desagrupada) throw fail();
  const rootPath = LISTS + listKey, salePath = SALES + list.ventaFbKey;
  const step = journal.steps.find(row => row?.path === rootPath), applied = journal.steps.find(row => row?.path === salePath);
  if (!object(applied?.changes) || !Array.isArray(sale.items) || !Array.isArray(applied.changes.items) ||
      !['items', 'costoTotal', 'margenPct', 'audit'].every(field => Object.hasOwn(applied.changes, field)) ||
      Object.entries(applied.changes).some(([field, value]) =>
        !['items', 'costoTotal', 'margenPct', 'audit'].includes(field) || !same(sale[field] ?? null, value))) throw fail();
  const fields = ['items', 'audit', 'estado', 'exteriorCanceladoEn', 'preparacionExteriorEliminada', 'simuladorParaguay'];
  if (!object(step?.changes) || !object(step.baseline) || Object.keys(step.changes).some(field => !fields.includes(field)) ||
      Object.keys(step.changes).sort().join(',') !== Object.keys(step.baseline).sort().join(',') ||
      Object.entries(step.baseline).some(([field, value]) => !same(list[field] ?? null, value)) ||
      step.changes.estado !== 'cancelada' || step.changes.exteriorCanceladoEn !== journal.stamp ||
      step.changes.simuladorParaguay != null || !Array.isArray(list.items) || !Array.isArray(step.changes.items) ||
      list.items.length !== step.changes.items.length || list.items.length > 100) throw fail();
  const historic = { simulador: list.simuladorParaguay ?? null, fecha: journal.stamp, usuario: journal.actor };
  const priorAudit = Array.isArray(list.audit) ? list.audit : Object.values(list.audit || {});
  const audit = step.changes.audit, last = Array.isArray(audit) ? audit.at(-1) : null;
  if (!same(Financial.normalizeRtdb(step.changes.preparacionExteriorEliminada ?? null), Financial.normalizeRtdb(historic)) ||
      !Array.isArray(audit) || !same(audit.slice(0, -1), priorAudit) || last?.ts !== journal.stamp ||
      last.usuario !== journal.actor || last.accion !== 'Preparación exterior eliminada; productos devueltos a proveedores locales' ||
      typeof last.fecha !== 'string' || Object.keys(last).sort().join(',') !== 'accion,fecha,ts,usuario') throw fail();
  const replaced = new Set(), mutable = new Set(['proveedor', 'proveedorKey', 'proveedorUrl', 'costoUnitario', 'origenVentaItem']);
  for (const [index, current] of list.items.entries()) {
    const next = step.changes.items[index];
    if (!object(current) || !object(next)) throw fail();
    if (current.esManoDeObra) { if (!same(current, next)) throw fail(); continue; }
    const position = typeof current.linea === 'number' ? current.linea :
      typeof current.linea === 'string' && /^(0|[1-9][0-9]*)$/.test(current.linea) ? Number(current.linea) : -1;
    const sold = sale.items[position];
    const aliases = ['productoKey', 'productoId', 'pid', 'fbKeyProducto', 'productoFbKey']
      .map(field => sold?.[field]).filter(value => value != null && value !== '');
    if (!Number.isSafeInteger(position) || position < 0 || replaced.has(position) || !object(sold) ||
        !key(current.productoKey) || !aliases.length || aliases.some(value => value !== current.productoKey) ||
        String(sold.cod || sold.codigo) !== current.codigo || Costs.quantity(sold) !== Number(current.cantidadNecesaria) ||
        sold.origenCompra !== 'Local' || sold.monedaCompra !== 'ARS' || sold.cotizacionCompra !== 1 ||
        Number(sold.cantidadCompraReal || 0) !== 0 || !key(sold.proveedorCompraKey) ||
        next.proveedorKey !== sold.proveedorCompraKey || next.proveedor !== sold.proveedorCompra ||
        next.proveedorUrl !== current.proveedorUrl && next.proveedorUrl !== sold.proveedorUrl &&
          next.proveedorUrl != null && next.proveedorUrl !== '' ||
        !amount(next.costoUnitario) || next.costoUnitario !== sold.costoUnitarioCompra ||
        !same(next.origenVentaItem, sold) ||
        Array.from(new Set([...Object.keys(current), ...Object.keys(next)])).some(field =>
          !mutable.has(field) && !same(current[field], next[field]))) throw fail();
    replaced.add(position);
  }
  if (!replaced.size) throw fail();
  const next = { ...structuredClone(list), estado: 'cancelada', exteriorCanceladoEn: journal.stamp,
    preparacionExteriorEliminada: structuredClone(historic), audit: structuredClone(audit),
    items: structuredClone(step.changes.items), cancelacionExteriorAplicada: operationId };
  archive(list, next, operationId, 'exterior-cancellation', journal, stamp);
  delete next.simuladorParaguay;
  delete next.cancelacionExteriorPendiente;
  const conditions = [evidence(Graph.ROOT + '/coverage/revision', coverageRevision),
    evidence(Graph.recordPath(salePath) + '/sourceHash', Financial.sourceDigest(sale))];
  return { ...result([{ path: rootPath, before: structuredClone(list), after: next }], conditions),
    purpose: 'purchase-costs' };
}

module.exports = Object.freeze({
  plan, finalizeExteriorApplication, finalizeGeneration, generationId,
  finalizeJointExteriorCancellation, finalizeSingleExteriorCancellation
});
