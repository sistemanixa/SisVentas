'use strict';

const {sourceDigest} = require('./sale-financial-dependencies-model');

const key = value => typeof value === 'string' && /^[-A-Za-z0-9_]{1,160}$/.test(value)
  && !['__proto__', 'constructor', 'prototype'].includes(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const oldProductKey = row => row?.productoKey || row?.codigo;
const oldQuantity = row => row?.cantidadOrdenada ?? row?.cantidad;
const fail = () => Object.assign(Error('Cambió la identidad de un material. Volvé a abrir la orden para editarla.'),
  {code:'SV_PURCHASE_MANUAL_ROW_IDENTITY', statusCode:409});

function resolve(order, items) {
  if (!Array.isArray(items) || !items.length || items.length > 100 || order && !Array.isArray(order.items)) throw fail();
  const previous = order?.items || [];
  const originalKeys = previous.map(oldProductKey);
  if (originalKeys.some(product => !key(product))) throw fail();
  const known = new Set(originalKeys);
  const explicit = item => item && ['sourceIndex', 'sourceHash', 'newRow'].some(field => Object.hasOwn(item, field));
  const positional = !!order && !items.some(explicit);
  if (positional && (items.length !== previous.length || known.size !== previous.length ||
    items.some((item, index) => item?.productKey !== originalKeys[index]))) throw fail();

  const used = new Set();
  return items.map((item, index) => {
    if (!item || !key(item.productKey) || !number(item.quantity) || item.quantity <= 0 || !number(item.unitCost)) throw fail();
    const indexed = Object.hasOwn(item,'sourceIndex') || Object.hasOwn(item,'sourceHash');
    const newIntent = Object.hasOwn(item,'newRow');
    if (newIntent && (item.newRow !== true || indexed || !order)) throw fail();
    let sourceIndex, original;
    if (indexed) {
      sourceIndex = item.sourceIndex;
      if (!order || !Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= previous.length ||
        used.has(sourceIndex) || !hash(item.sourceHash) || originalKeys[sourceIndex] !== item.productKey ||
        sourceDigest(previous[sourceIndex]) !== item.sourceHash) throw fail();
      used.add(sourceIndex);
      original = previous[sourceIndex];
    } else if (positional) {
      sourceIndex = index;
      original = previous[index];
    } else if (known.has(item.productKey) && !newIntent) {
      throw fail();
    }
    const previousQuantity = oldQuantity(original);
    if (original && !number(previousQuantity)) throw fail();
    if (order && order.origen !== 'manual' && (items.length !== previous.length ||
      sourceIndex !== index || item.quantity !== previousQuantity)) throw fail();
    return {input:item, previous:original, requiresCatalog:!original || item.quantity > previousQuantity};
  });
}

module.exports = Object.freeze({resolve});
