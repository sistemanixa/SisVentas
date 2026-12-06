'use strict';
const Financial = require('./sale-financial-dependencies-model');
const Quote = require('./commercial-models/purchase-exterior-close-money.v1');

const ROOT = 'sv_purchase_exterior_source_shapes';
const COST_POLICY = 'sale-cost-micro-v1';
const LIMIT = BigInt(Number.MAX_SAFE_INTEGER);
const SCALE = 1000000n;
const MAX_ITEMS = 1000;
const MAX_SOURCES = 20;
const UNIT_FIELDS = [
  'costoUnitarioAntesPreparacion', 'costoCompraAnterior', 'costoUnitarioPresupuestado',
  'costoUnitarioCompra', 'costoUnitario', 'costoCompra'
];
const QUANTITY_FIELDS = ['qty', 'cantidad', 'cant'];
const SOURCE_PATH = /^sisventas\/(ventas|listas_materiales)\/([-A-Za-z0-9_]{1,160})$/;
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const HEX = /^[a-f0-9]{64}$/;
const hex = value => typeof value === 'string' && value.length === 64 && HEX.test(value);
const present = value => value !== undefined && value !== null;
const record = value => value !== null && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

function coordinates(path) {
  if (typeof path !== 'string' || path !== path.trim()) return null;
  const matched = SOURCE_PATH.exec(path);
  return matched && !BLOCKED_KEYS.has(matched[2]) ? {domain: matched[1], key: matched[2]} : null;
}

function recordPath(path) {
  if (!coordinates(path)) throw new TypeError('Se requiere la ruta de una venta o lista de materiales.');
  return ROOT + '/' + Financial.digest(path);
}

function countDense(rows, minimum, maximum) {
  if (!Array.isArray(rows) || rows.length < minimum || rows.length > maximum ||
      Object.keys(rows).length !== rows.length) return null;
  for (let index = 0; index < rows.length; index++) {
    if (!Object.hasOwn(rows, index) || !record(rows[index])) return null;
  }
  return rows.length;
}

function quantity(item) {
  const values = QUANTITY_FIELDS.filter(field => Object.hasOwn(item, field)).map(field => item[field]);
  if (!values.length) return null;
  let units;
  for (const value of values) {
    if (typeof value === 'string' && (value.trim() !== value || !/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value))) return null;
    const fraction = Quote.decimal(value);
    const micro = fraction.n * (SCALE / fraction.d);
    if (micro === 0n || (units !== undefined && units !== micro)) return null;
    units = micro;
  }
  return values[0];
}

function costMicro(item) {
  if (present(item.costoTotalCompra)) {
    const total = Quote.decimal(item.costoTotalCompra);
    return total.n * (SCALE / total.d);
  }
  const historical = UNIT_FIELDS.map(field => item[field]).find(value => present(value) && value !== '');
  const qty = quantity(item);
  if (!present(historical) || qty === null) return null;
  return BigInt(Quote.survivingAtCost(qty, historical)) * (SCALE / 100n);
}

function saleFields(items) {
  let total = 0n;
  for (const item of items) {
    const contribution = costMicro(item);
    if (contribution === null) return null;
    total += contribution;
    if (total > LIMIT) return null;
  }
  return {canonicalCostMicro: Number(total), costPolicy: COST_POLICY};
}

function listFields(raw) {
  const joint = raw.origen === 'conjunta';
  const sources = !joint && !present(raw.sources) ? [] : raw.sources;
  const sourcesCount = countDense(sources, joint ? 1 : 0, joint ? MAX_SOURCES : 0);
  return sourcesCount === null ? null : {sourcesDense: true, sourcesCount};
}

function image(path, raw) {
  const source = coordinates(path);
  if (!source || !record(raw)) return null;
  const isSale = source.domain === 'ventas';
  const minimum = !isSale && raw.origen === 'stock_paraguay' ? 0 : 1;
  const items = !present(raw.items) && minimum === 0 ? [] : raw.items;
  const itemsCount = countDense(items, minimum, MAX_ITEMS);
  const sourceRevision = raw._svReadRevision ?? 0;
  if (itemsCount === null || !Number.isSafeInteger(sourceRevision) || sourceRevision < 0) return null;

  try {
    const fields = isSale ? saleFields(items) : listFields(raw);
    if (fields === null) return null;
    // A row with only null or empty containers disappears from the committed RTDB image.
    const normalized = Financial.normalizeRtdb(raw);
    if (itemsCount > 0 && countDense(normalized?.items, minimum, MAX_ITEMS) !== itemsCount) return null;
    if (fields.sourcesCount > 0 && countDense(normalized?.sources, 1, MAX_SOURCES) !== fields.sourcesCount) return null;
    return {schema: 1, ...source, path, sourceHash: Financial.sourceDigest(raw), sourceRevision,
      dense: true, itemsCount, ...fields};
  } catch (_) {
    // The existing relation index can still maintain originals ineligible for direct close.
    return null;
  }
}

function patchForChanges(changes) {
  const patch = {};
  for (const {path, after} of changes) {
    if (!coordinates(path)) continue;
    const target = recordPath(path);
    if (Object.hasOwn(patch, target)) throw new TypeError('Original repetido en la actualización de índices.');
    patch[target] = image(path, after);
  }
  return patch;
}

function isProjectionEntry(path, value) {
  if (typeof path !== 'string' || !path.startsWith(ROOT + '/') || !hex(path.slice(ROOT.length + 1))) return false;
  // Deletions are limited to originals already bound by the projection capability.
  if (value === null) return true;
  if (!record(value)) return false;
  const source = coordinates(value.path);
  if (!source || value.schema !== 1 || value.domain !== source.domain || value.key !== source.key ||
      recordPath(value.path) !== path || value.dense !== true || !hex(value.sourceHash) ||
      !Number.isSafeInteger(value.sourceRevision) || value.sourceRevision < 0) return false;

  const isSale = source.domain === 'ventas';
  const common = ['dense', 'domain', 'itemsCount', 'key', 'path', 'schema', 'sourceHash', 'sourceRevision'];
  if (!Number.isSafeInteger(value.itemsCount) || value.itemsCount < (isSale ? 1 : 0) || value.itemsCount > MAX_ITEMS) return false;
  if (isSale) {
    if (value.costPolicy !== COST_POLICY || !Number.isSafeInteger(value.canonicalCostMicro) || value.canonicalCostMicro < 0) return false;
    common.push('canonicalCostMicro', 'costPolicy');
  } else {
    if (value.sourcesDense !== true || !Number.isSafeInteger(value.sourcesCount) ||
        value.sourcesCount < 0 || value.sourcesCount > MAX_SOURCES ||
        (value.sourcesCount > 0 && value.itemsCount === 0)) return false;
    common.push('sourcesDense', 'sourcesCount');
  }
  return Object.keys(value).sort().join(',') === common.sort().join(',');
}

module.exports = Object.freeze({ROOT, COST_POLICY, image, recordPath, patchForChanges, isProjectionEntry});
