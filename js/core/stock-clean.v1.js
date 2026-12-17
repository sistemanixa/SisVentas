(function (root, factory) {
  'use strict';
  const api = factory(typeof module === 'object' && module.exports ? require('./commercial-money.v1') : root.SVCommercialMoney);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVStockClean = api;
})(typeof window === 'object' ? window : globalThis, function (Money) {
  'use strict';

  const MAX_SLOTS = 100;
  const MAX_DENOMINATOR = 10n ** 15n;
  const MAX_UNITS = (1n << 52n) - 1n;
  const KINDS = Object.freeze({ delivery: -1, installation: 0, returnPending: 0, returnReceived: 1, custody: 0 });
  const CUSTODY_FIELDS = Object.freeze(['instalada', 'devueltaPendiente', 'enTecnico', 'danada', 'faltante']);
  const FIELDS = Object.freeze(['vendida', 'entregada', 'instalada', 'devueltaPendiente', 'devuelta', 'enTecnico', 'danada', 'faltante']);
  const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
    !['constructor', 'prototype', '__proto__'].includes(value);
  const plain = value => value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
  const own = (value, name) => Object.hasOwn(value, name);
  const fail = (suffix, message) => { throw Object.assign(Error(message), { code: 'SV_STOCK_CLEAN_' + suffix }); };
  const review = message => fail('REVIEW', message);
  const sum = values => values.reduce((total, value) => total + value, 0n);

  function rational(value, input = false) {
    if ((!input && typeof value !== 'number') ||
        (input && typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0)))) {
      review('La cantidad requiere una representación decimal verificable.');
    }
    let exact;
    try { exact = Money.decimal(value); }
    catch (_) { review('La cantidad requiere una representación decimal verificable.'); }
    let { n, d } = exact;
    if (n < 0n || d <= 0n) review('La cantidad no puede ser negativa.');
    while (d > 1n && n % 10n === 0n) { n /= 10n; d /= 10n; }
    if (d > MAX_DENOMINATOR) review('La precisión existente requiere conciliación antes de operar.');
    return { n, d };
  }

  function exactNumerator(value, scale) {
    if (scale % value.d) review('Las cantidades no comparten una unidad exacta.');
    return bounded(value.n * (scale / value.d));
  }

  function bounded(n) {
    if (n < 0n || n > MAX_UNITS) review('La cantidad excede la capacidad decimal exacta de esta operación.');
    return n;
  }

  function originalNumber(n, d) {
    const numerical = Number(n) / Number(d);
    const replay = rational(numerical);
    if (replay.n * d !== n * replay.d) review('La cantidad no se conserva exactamente en Firebase.');
    return numerical;
  }

  function revision(value) {
    if (!Number.isSafeInteger(value) || value < 0 || value >= Number.MAX_SAFE_INTEGER) {
      review('La revisión del registro requiere conciliación.');
    }
    return value;
  }

  function readRow(row, productKey) {
    if (!plain(row) || row.productoKey !== productKey ||
        row.esManoDeObra === true || row.stockPendiente === true || row._recuperado === true ||
        !own(row, 'vendida') || !own(row, 'entregada') || !own(row, 'instalada')) {
      review('El material original requiere revisión.');
    }
    const values = Object.fromEntries(FIELDS.map(name => [name, rational(own(row, name) ? row[name] : 0)]));
    if (own(row, 'cantidadInstalada')) {
      const alias = rational(row.cantidadInstalada);
      if (alias.n * values.instalada.d !== values.instalada.n * alias.d) review('El material tiene cantidades instaladas contradictorias.');
    }
    return values;
  }

  function rowSnapshot(values, scale) {
    return Object.fromEntries(FIELDS.map(name => [name, exactNumerator(values[name], scale)]));
  }

  function free(before) {
    const { vendida, entregada, instalada, devueltaPendiente, devuelta, enTecnico, danada, faltante } = before;
    const left = entregada - sum([instalada, devueltaPendiente, devuelta, danada, faltante]);
    if (!vendida || entregada > vendida || left < 0n || enTecnico > left) review('La custodia original no es coherente.');
    return left;
  }

  function change(kind, before, qty) {
    const available = free(before);
    const after = { ...before };
    if (qty <= 0n) fail('INPUT', 'Ingresá una cantidad mayor que cero.');
    switch (kind) {
      case 'delivery':
        if (qty > before.vendida - before.entregada) fail('QUANTITY', 'La cantidad supera lo pendiente de entrega.');
        after.entregada += qty;
        break;
      case 'installation':
      case 'returnPending':
        if (qty > available) fail('QUANTITY', 'La cantidad supera la custodia disponible en la OT.');
        after.enTecnico = before.enTecnico > qty ? before.enTecnico - qty : 0n;
        after[kind === 'installation' ? 'instalada' : 'devueltaPendiente'] += qty;
        break;
      case 'returnReceived':
        if (qty > before.devueltaPendiente) fail('QUANTITY', 'La cantidad supera la devolución pendiente.');
        after.devueltaPendiente -= qty;
        after.devuelta += qty;
        break;
    }
    for (const value of Object.values(after)) bounded(value);
    free(after);
    return after;
  }

  function readCustodyTarget(target) {
    if (!plain(target) || Object.keys(target).length !== CUSTODY_FIELDS.length || !CUSTODY_FIELDS.every(name => own(target, name))) {
      fail('INPUT', 'La rendición necesita las cantidades de custodia completas.');
    }
    return Object.fromEntries(CUSTODY_FIELDS.map(name => [name, rational(target[name], true)]));
  }

  function changeCustody(before, target, scale) {
    free(before);
    const after = { ...before };
    for (const name of CUSTODY_FIELDS) after[name] = exactNumerator(target[name], scale);
    if (after.instalada < before.instalada) fail('QUANTITY', 'Corregí la instalación anterior antes de disminuir su cantidad.');
    if (sum([after.instalada, after.devueltaPendiente, after.devuelta, after.enTecnico, after.danada, after.faltante]) > after.entregada) {
      fail('QUANTITY', 'La rendición supera la cantidad entregada.');
    }
    return after;
  }

  function putRow(row, before, after, scale) {
    const result = { ...row };
    for (const name of FIELDS) {
      if (after[name] !== before[name]) result[name] = originalNumber(after[name], scale);
      else if (own(row, name)) originalNumber(before[name], scale);
    }
    if (own(row, 'cantidadInstalada') && after.instalada !== before.instalada) {
      result.cantidadInstalada = result.instalada;
    }
    return result;
  }

  const wire = values => Object.fromEntries(FIELDS.map(name => [name, Number(values[name])]));

  function plan({ operationId, otKey, expectedOTRevision, kind, rows, stocks = {}, lines, regularizeDelivery = false } = {}) {
    if (!key(operationId) || !key(otKey) || !own(KINDS, kind) || !plain(rows) || !plain(stocks) ||
        !Array.isArray(lines) || lines.length < 1 || lines.length > MAX_SLOTS) {
      fail('INPUT', 'La operación no tiene un lote de materiales válido.');
    }
    const beforeRevision = revision(expectedOTRevision), stockDirection = KINDS[kind];
    const custody = kind === 'custody';
    const lineValue = custody ? 'target' : 'quantity';
    const byProduct = new Map(), rowSlots = {}, productSlots = {};
    const selectedRows = new Set();
    for (const line of lines) {
      if (!plain(line) || Object.keys(line).length !== 3 ||
          !key(line.rowKey) || !key(line.productKey) || !own(line, lineValue) || selectedRows.has(line.rowKey)) {
        fail('INPUT', 'El lote repite o no identifica una fila.');
      }
      if (!own(rows, line.rowKey)) review('No se encontró la fila original.');
      const row = rows[line.rowKey], quantities = readRow(row, line.productKey);
      selectedRows.add(line.rowKey);
      if (!byProduct.has(line.productKey)) byProduct.set(line.productKey, []);
      const movement = custody ? { target: readCustodyTarget(line.target) } : { qty: rational(line.quantity, true) };
      byProduct.get(line.productKey).push({ rowKey: line.rowKey, row, quantities, ...movement });
    }
    const groups = [], slots = [], nextRows = {}, nextStocks = {};
    for (const [productKey, entries] of byProduct) {
      const groupIndex = groups.length, first = slots.length;
      const stock = stockDirection === 0 ? null : own(stocks, productKey) && stocks[productKey];
      if (stockDirection && !plain(stock)) review('No hay disponible verificable para el producto.');
      const oldGeneral = stock ? rational(stock.general) : null;
      const rationals = entries.flatMap(entry => [...Object.values(entry.quantities), ...(custody ? Object.values(entry.target) : [entry.qty])]);
      if (oldGeneral) rationals.push(oldGeneral);
      const d = rationals.reduce((scale, value) => value.d > scale ? value.d : scale, 1n);
      productSlots[productKey] = groupIndex;
      let prefix = 0n;
      for (const entry of entries) {
        const index = slots.length, before = rowSnapshot(entry.quantities, d);
        const slot = { operationId, index, group: groupIndex, rowKey: entry.rowKey };
        let after;
        if (custody) after = changeCustody(before, entry.target, d);
        else {
          const qty = exactNumerator(entry.qty, d);
          originalNumber(qty, d);
          after = change(kind, before, qty);
          prefix = bounded(prefix + qty);
          slot.qty = Number(qty);
          slot.prefix = Number(prefix);
        }
        nextRows[entry.rowKey] = putRow(entry.row, before, after, d);
        rowSlots[entry.rowKey] = index;
        slots.push({ ...slot, before: wire(before), after: wire(after) });
      }
      const group = { operationId, index: groupIndex, productKey, first, last: slots.length - 1,
        denominator: Number(d), ...(custody ? {} : { total: Number(prefix) }) };
      if (stock) {
        const oldN = exactNumerator(oldGeneral, d), rawN = oldN + BigInt(stockDirection) * prefix;
        const shortfall = regularizeDelivery === true && kind === 'delivery' && rawN < 0n ? -rawN : 0n;
        if (shortfall) originalNumber(shortfall, d);
        const newN = rawN + shortfall;
        if (newN < 0n) {
          const available = originalNumber(oldN, d), requested = originalNumber(prefix, d);
          const fmt = n => n.toLocaleString('es-AR', { maximumFractionDigits: 15 });
          const code = entries[0].row.cod || entries[0].row.codigo;
          const label = typeof code === 'string' && /^[A-Za-z0-9_.-]{1,48}$/.test(code) ? code + ' · ' : '';
          throw Object.assign(Error(label + 'Stock insuficiente. Disponible: ' + fmt(available) +
            '. Solicitado: ' + fmt(requested) + '. Revisá la cantidad antes de entregar.'), {
            code: 'SV_STOCK_CLEAN_INSUFFICIENT', productKey, available, requested
          });
        }
        bounded(newN);
        const oldRevision = revision(stock.revision);
        group.stock = { ...(shortfall ? {regularized: Number(shortfall)} : {}), beforeGeneral: Number(oldN), afterGeneral: Number(newN), beforeRevision: oldRevision,
          afterRevision: oldRevision + 1 };
        nextStocks[productKey] = { general: originalNumber(newN, d), revision: oldRevision + 1 };
      }
      groups.push(group);
    }
    const otRevision = beforeRevision + 1;
    return {
      otRevision, rows: nextRows, stocks: nextStocks,
      certificate: { schema: 1, operationId, otKey, kind, beforeOTRevision: beforeRevision, afterOTRevision: otRevision,
        lineCount: slots.length, groupCount: groups.length, lines: slots, groups, rowSlots, productSlots }
    };
  }

  return Object.freeze({ plan, MAX_SLOTS, MAX_DENOMINATOR: Number(MAX_DENOMINATOR), MAX_UNITS: Number(MAX_UNITS) });
});
