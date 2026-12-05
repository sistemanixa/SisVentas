'use strict';

const { isDeepStrictEqual: same } = require('node:util');
const Legacy = require('./purchase-legacy-journal-recovery-plan');
const Costs = require('./commercial-models/purchase-receipt-costs.v1');
const Money = require('./commercial-models/commercial-money.v1');
const Graph = require('./sale-delete-target-index');
const Manifest = require('./purchase-scalar-manifest');
const ORDER = 'sisventas/ordenes/';
const STOCK = 'sisventas/inventario_operativo/';
const SALE = 'sisventas/ventas/';
const key = value => typeof value === 'string' && /^[-A-Za-z0-9_]{1,160}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));
const amount = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const time = value => Number.isSafeInteger(value) && value > 0;
const present = (path, value) => ({ path, present: true, value });
const absent = path => ({ path, present: false });
const review = (stage, remedy, context = {}) => Object.assign(
  Error('La operación quedó pendiente en ' + stage + '. ' + remedy),
  { code: 'SV_PURCHASE_LEGACY_PARTIAL_REVIEW', statusCode: 409, stage, ...context }
);
const reviewOrder = () => review('la orden', 'Volvé a abrirla y verificá el diario y sus renglones.');
const reviewStock = (productKey, remedy) => review('el stock de ' + productKey, remedy, { productKey });
const reviewLine = (line, remedy) => review('el renglón ' + (line + 1), remedy, { line });

function groupOrder(items) {
  const groups = new Map();
  for (const [index, item] of items.entries()) {
    const product = item?.productoKey, ordered = item?.cantidadOrdenada ?? item?.cantidad;
    const received = item?.cantidadRecibida ?? 0;
    if (!key(product) || !amount(ordered) || ordered === 0 || !amount(received) || received > ordered) {
      throw reviewLine(index, 'Confirmá la clave técnica y las cantidades originales.');
    }
    const pending = Money.quantitySum([ordered, -received]);
    groups.set(product, Money.quantitySum([groups.get(product) ?? 0, pending]));
  }
  return groups;
}

function receiptLines(order, journal, outstanding) {
  if (!Array.isArray(journal.movements) || !journal.movements.length || journal.movements.length > 100) throw reviewOrder();
  const indices = new Set(), groups = new Map();
  for (const movement of journal.movements) {
    const index = movement?.index;
    if (!Number.isSafeInteger(index) || index < 0 || index >= order.items.length) throw reviewOrder();
    const item = order.items[index], product = item.productoKey;
    if (indices.has(index) || !same(movement.item, item) || !amount(movement.qty) || movement.qty === 0 ||
        !amount(movement.costoUnitarioReal) || movement.costoUnitarioReal === 0 ||
        !key(movement.proveedorKey) || typeof movement.proveedor !== 'string' || !movement.proveedor.trim() ||
        !amount(item.cantidadRecibida ?? 0) || typeof item.codigo !== 'string' || !item.codigo.trim() ||
        typeof item.descripcion !== 'string' ||
        Money.quantitySum([item.cantidadRecibida ?? 0, movement.qty]) > (item.cantidadOrdenada ?? item.cantidad)) {
      throw reviewLine(index, 'Compará el diario con el material, el proveedor y el importe guardados.');
    }
    indices.add(index);
    const previous = groups.get(product) || { quantity: 0, cost: 0, item };
    if (previous.item.codigo !== item.codigo || previous.item.descripcion !== item.descripcion) {
      throw reviewLine(index, 'Verificá la identidad de los renglones que apuntan al mismo producto.');
    }
    const quantity = Money.quantitySum([previous.quantity, movement.qty]);
    if (quantity > outstanding.get(product)) throw reviewLine(index, 'Verificá cuánto queda pendiente de recibir.');
    const cost = previous.cost + movement.qty * movement.costoUnitarioReal;
    if (!amount(cost)) throw reviewLine(index, 'Verificá el importe histórico de la recepción.');
    groups.set(product, { quantity, cost, item });
  }
  return groups;
}

// The historical stock writer changes the balance and sets its marker in the
// same transaction. Use absence only on a fresh original with an identifiable
// order contribution, intact purchase markers and no evidence of a shared pool.
function exclusiveStock({ original, orderKey, order, productKey, expected, operationId, stamp, anchor }) {
  const admission = 'compra_' + orderKey;
  const codes = new Set(order.items.filter(item => item.productoKey === productKey).map(item => item.codigo));
  const receipts = new Map((order.recepciones || []).filter(row => key(row?.id) && time(row.ts) &&
    Array.isArray(row.items) && row.items.some(item => codes.has(item?.codigo))).map(row => [row.id, row.ts]));
  const markers = original?.operaciones;
  if (!object(original) || !object(markers) || !time(markers[admission]) || markers[admission] > anchor ||
      original.enCompra !== expected || expected <= 0 || Object.hasOwn(markers, operationId) ||
      Object.entries(markers).some(([id, value]) => !time(value) || value > stamp ||
        id !== admission && receipts.get(id) !== value)) {
    throw reviewStock(productKey, 'Conciliá la entrada pendiente y su orden original antes de retomar esta operación.');
  }
  return admission;
}

function stockEffect({ original, productKey, group, action, order, orderKey, journal, operationId, stamp }) {
  const next = structuredClone(original);
  next.enCompra = Money.quantitySum([original.enCompra, -group.quantity]);
  if (action === 'receipt') {
    if (!amount(original.general) || !amount(original.reservado) ||
        original.costoReferenciaStock?.receipt === operationId) {
      throw reviewStock(productKey, 'Verificá el saldo y los comprobantes de stock de la recepción original.');
    }
    next.codigo = group.item.codigo;
    next.descripcion = group.item.descripcion;
    if (order.ventaFbKey) {
      const prior = original.asignaciones?.[order.ventaFbKey];
      if (original.asignaciones != null && !object(original.asignaciones) ||
          prior != null && (!object(prior) || !amount(prior.reservado) ||
            prior.ventaId && order.ventaId && prior.ventaId !== order.ventaId)) {
        throw reviewStock(productKey, 'Verificá la reserva de la venta que figura en la orden.');
      }
      next.reservado = Money.quantitySum([original.reservado, group.quantity]);
      next.asignaciones = { ...(next.asignaciones || {}), [order.ventaFbKey]: {
        ...(prior || { consumido: 0, liberado: 0 }), reservado: Money.quantitySum([prior?.reservado ?? 0, group.quantity]),
        ventaId: order.ventaId || ''
      } };
    } else {
      if (original.costoReferenciaStock != null && (!object(original.costoReferenciaStock) ||
          !time(original.costoReferenciaStock.stamp) || original.costoReferenciaStock.stamp > journal.ts)) {
        throw reviewStock(productKey, 'Revisá la referencia de costo posterior antes de recuperar este ingreso.');
      }
      next.general = Money.quantitySum([original.general, group.quantity]);
      next.costoReferenciaStock = { unit: group.cost / group.quantity, order: orderKey, number: order.numero || '',
        stamp: journal.ts, receipt: operationId, basis: 'costo_final_con_gastos' };
    }
  }
  next.actualizadoEn = stamp;
  next.operaciones[operationId] = action === 'receipt' ? journal.ts : stamp;
  return next;
}

function saleEffect({ sale, journal, order, orderKey, operationId, stamp }) {
  if (!object(sale) || sale.eliminado || sale.anulado || sale.anulada || !Array.isArray(sale.items) ||
      sale.items.length > 100 || !same(sale.ordenesCompraIds, [orderKey]) ||
      order.listaMaterialesId && sale.listaMaterialesId !== order.listaMaterialesId ||
      sale.recepcionesAplicadas != null && !object(sale.recepcionesAplicadas)) {
    throw review('la venta vinculada', 'Verificá que el renglón pertenezca a esta orden y que no tenga otra orden de compra.');
  }
  const receipts = new Map((order.recepciones || []).map(entry => [entry?.id, entry?.ts]));
  if (Object.entries(sale.recepcionesAplicadas || {}).some(([id, ts]) =>
    !time(ts) || !time(receipts.get(id)) || ts < receipts.get(id) || ts > journal.ts)) {
    throw review('la venta vinculada', 'Contrastá el historial de recepciones de la venta y de la orden.');
  }
  const next = structuredClone(sale), used = new Set();
  for (const movement of journal.movements) {
    const item = order.items[movement.index];
    if (!Number.isSafeInteger(item.sourceLine) && (typeof item.sourceLine !== 'string' ||
        !/^(?:0|[1-9][0-9]*)$/.test(item.sourceLine)) || !amount(item.sourceOriginalUnit) ||
        !amount(item.sourceSaleQty) || item.sourceSaleQty === 0) {
      throw reviewLine(movement.index, 'Recuperá la posición, cantidad y costo históricos del renglón de venta.');
    }
    let position;
    try { position = Costs.resolve(sale.items, item); } catch {
      throw reviewLine(movement.index, 'Verificá la identidad y el costo de origen del renglón de venta.');
    }
    const sold = sale.items[position], beforeQty = item.cantidadRecibida ?? 0;
    const products = ['productoKey', 'productoFbKey', 'fbKeyProducto', 'productoId', 'pid']
      .map(field => sold[field]).filter(value => value != null && value !== '');
    if (used.has(position) || !products.length || products.some(value => value !== item.productoKey) ||
        String(sold.cod || sold.codigo || '').trim().toUpperCase() !== item.codigo.trim().toUpperCase() ||
        (sold.cantidadCompraReal ?? 0) !== beforeQty ||
        (sold.costoRealCompraAcumulado ?? 0) !== (item.costoRealAcumulado ?? 0) ||
        beforeQty > 0 && receipts.size === 0) {
      throw reviewLine(movement.index, 'Conciliá la cantidad y el costo acumulados con los comprobantes originales.');
    }
    used.add(position);
    try {
      next.items[position] = Costs.apply(sold, item, movement, row =>
        row.costoTotalCompra ?? Money.product(Costs.original(row), Costs.quantity(row)));
    } catch {
      throw reviewLine(movement.index, 'Revisá la preparación de la venta antes de recuperar el costo.');
    }
  }
  const movements = new Map(journal.movements.map(row => [row.index, row.qty]));
  const complete = order.items.every((item, index) =>
    Money.quantitySum([item.cantidadRecibida ?? 0, movements.get(index) ?? 0]) === (item.cantidadOrdenada ?? item.cantidad));
  try {
    next.costoTotal = Money.sum(next.items.map(item => item.costoTotalCompra ??
      Money.product(Costs.original(item), Costs.quantity(item))));
  } catch { throw review('los costos de la venta', 'Verificá que los importes históricos estén completos.'); }
  const base = Number(sale.subtotal) > 0 ? Number(sale.subtotal) :
    Math.max(0, Number(sale.total ?? sale.totalVenta) - (sale.conIva === false ? 0 : Number(sale.iva ?? 0)));
  if (!amount(base) || !amount(next.costoTotal)) throw review('los costos de la venta', 'Verificá los importes originales.');
  next.margenPct = base ? (base - next.costoTotal) / base * 100 : 0;
  if (!Number.isFinite(next.margenPct)) throw review('los costos de la venta', 'Verificá los importes originales.');
  next.compraEstado = complete ? 'recibida_parcial_o_total' : 'recepcion_parcial';
  next.conciliacionCompraActualizadaEn = stamp;
  next.conciliacionCompraActualizadaPor = journal.usuario;
  next.recepcionesAplicadas = { ...(next.recepcionesAplicadas || {}), [operationId]: stamp };
  return next;
}

function plan(input) {
  const { action, orderKey, order, operationId, inventory, sale, stamp, coverageRevision } = input;
  if (!key(orderKey) || !key(operationId) || !object(order) || order.fbKey != null && order.fbKey !== orderKey ||
      !object(inventory) || !time(stamp) || !time(coverageRevision) || !Array.isArray(order.items) ||
      !order.items.length || order.items.length > 100 || order.generacionPendiente ||
      order.recepciones != null && (!Array.isArray(order.recepciones) || order.recepciones.length > 1000)) throw reviewOrder();
  if (!order.recepcionPendiente && !order.cancelacionPendiente) {
    const old = Legacy.plan(input);
    if (old.alreadyRecovered) return old;
    throw reviewOrder();
  }
  const receipt = action === 'receipt', journal = order.recepcionPendiente;
  if (receipt ? !object(journal) || journal.id !== operationId || !/^r_\d+_[a-z0-9]+$/.test(operationId) ||
      !time(journal.ts) || journal.ts > stamp || order.cancelacionPendiente || order.ventaId && !key(order.ventaFbKey) ||
      order.ventaFbKey && !key(order.ventaFbKey)
      : action !== 'cancellation' || order.cancelacionPendiente !== true || order.estado !== 'cancelada' ||
        operationId !== 'cancel_' + orderKey || journal || !time(order.actualizadoEn) || order.actualizadoEn > stamp) throw reviewOrder();
  const outstanding = groupOrder(order.items);
  const groups = receipt ? receiptLines(order, journal, outstanding)
    : new Map([...outstanding].map(([product, quantity]) => [product, { quantity }]));
  const records = [], conditions = new Map(), skipped = new Set(), future = structuredClone(inventory);
  const coverage = Graph.ROOT + '/coverage/revision';
  conditions.set(coverage, present(coverage, coverageRevision));
  const saleMap = sale?.recepcionesAplicadas;
  const saleMarked = receipt && order.ventaFbKey && object(saleMap) && Object.hasOwn(saleMap, operationId);
  for (const [product, group] of groups) {
    const original = inventory[product], path = STOCK + product + '/operaciones/' + operationId;
    if (!object(original) || original.operaciones != null && !object(original.operaciones)) {
      throw reviewStock(product, 'Cargá el inventario original y confirmá su historial.');
    }
    if (Object.hasOwn(original.operaciones || {}, operationId)) {
      const marker = original.operaciones[operationId];
      if (receipt ? marker !== journal.ts : !time(marker) || marker > stamp) {
        throw reviewStock(product, 'El identificador existe con otro valor. Revisá esa misma operación.');
      }
      conditions.set(path, present(path, marker));
      continue;
    }
    if (saleMarked) {
      throw reviewStock(product, 'La venta tiene el comprobante pero falta el del inventario. Conciliá ambos originales.');
    }
    if (!receipt && group.quantity === 0) {
      // Legacy cancellation finalization expects a marker even when its old
      // transaction would have subtracted zero. Do not manufacture one.
      throw reviewStock(product, 'La orden no tiene saldo pendiente para este producto y falta su comprobante original.');
    }
    const admission = exclusiveStock({ original, orderKey, order, productKey: product, expected: outstanding.get(product),
      operationId, stamp, anchor: receipt ? journal.ts : order.actualizadoEn });
    const next = stockEffect({ original, productKey: product, group, action, order, orderKey, journal, operationId, stamp });
    future[product] = next;
    records.push({ path: STOCK + product, before: structuredClone(original), after: next });
    const root = STOCK + product + '/operaciones/' + admission;
    conditions.set(root, present(root, original.operaciones[admission]));
    conditions.set(path, absent(path));
    skipped.add(path);
  }
  let futureSale = sale;
  if (receipt && order.ventaFbKey && !saleMarked) {
    const path = SALE + order.ventaFbKey;
    futureSale = saleEffect({ sale, journal, order, orderKey, operationId, stamp });
    records.push({ path, before: structuredClone(sale), after: futureSale });
    const marker = path + '/recepcionesAplicadas/' + operationId, graph = Graph.recordPath(path) + '/sourceHash';
    conditions.set(marker, absent(marker));
    conditions.set(graph, present(graph, Graph.image(path, sale).sourceHash));
    skipped.add(marker);
    skipped.add(graph);
  }
  let settled;
  try { settled = Legacy.plan({ ...input, inventory: future, sale: futureSale }); }
  catch (error) {
    if (error?.code === 'SV_PURCHASE_LEGACY_JOURNAL_REVIEW' || error?.name === 'Error' && !error.code) throw reviewOrder();
    throw error;
  }
  for (const condition of settled.preconditions) {
    if (skipped.has(condition.path)) continue;
    const prior = conditions.get(condition.path);
    if (prior && !same(prior, condition)) throw reviewOrder();
    conditions.set(condition.path, condition);
  }
  records.push(...settled.records);
  const preconditions = [...conditions.values()];
  if (records.length > 64) throw review('la cantidad de registros', 'Revisá la orden con el circuito de conciliación.');
  Manifest.conditions(preconditions, 4096);
  return { purpose: receipt ? 'purchase-receipt' : 'purchase-order', records, preconditions };
}

module.exports = Object.freeze({ plan });
