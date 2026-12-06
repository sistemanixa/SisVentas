'use strict';

// Rules expressions are installed by the S4 envelope in closed group and leaf
// validators. Callers cannot select which reciprocal proof functions are used.
const N = require('./purchase-exterior-close-number-rules.cjs');
const G = require('./purchase-exterior-close-group-rules.cjs');
const and = parts => '(' + parts.map(part => '(' + part + ')').join(' && ') + ')';
const or = parts => '(' + parts.map(part => '(' + part + ')').join(' || ') + ')';
const c = (node, name) => node + '.child(' + JSON.stringify(name) + ')';
const v = (node, name) => c(node, name) + '.val()';
const index = (node, slot) => node + '.child((' + slot + ") + '')";
const keyChild = (node, key) => node + '.child(' + key + ')';
const equal = (left, right) => left + ' === ' + right;
const absent = node => '!' + node + '.exists()';
const exists = node => node + '.exists()';
const collection = (node, field, slot) => index(c(node, field), slot);
const slotOf = (node, field = 'slot', min = 0, max = 4095) => N.integer(c(node, field), min, max);
const priceAt = (receipt, slot) => collection(receipt, 'closingPrices', slot);
const invAt = (receipt, slot) => collection(receipt, 'inventory', slot);
const assignAt = (group, slot) => collection(group, 'assignments', slot);

function sameInventory(price, group) {
  return and([
    equal(v(price, 'excluded'), 'null') + ' || ' + equal(v(price, 'excluded'), 'false'),
    equal(v(price, 'inventorySlot'), v(group, 'slot')),
    equal(v(price, 'productKey'), v(group, 'productKey'))
  ]);
}

function inventoryEntry(group, line, price) {
  return and([
    exists(line),
    equal(v(line, 'slot'), v(price, 'inventoryLineSlot')),
    equal(v(line, 'priceSlot'), v(price, 'slot')),
    sameInventory(price, group)
  ]);
}

function sameAssignment(group, assignment, price) {
  const reverse = keyChild(c(group, 'assignmentBySale'), v(assignment, 'saleKey'));
  return and([
    exists(assignment),
    equal(v(price, 'assignmentSlot'), v(assignment, 'slot')),
    equal(v(price, 'ventaKey'), v(assignment, 'saleKey')),
    equal(v(reverse, 'slot'), v(assignment, 'slot'))
  ]);
}

function priceLinks({receipt, price}) {
  const group = invAt(receipt, v(price, 'inventorySlot'));
  const line = collection(group, 'lines', v(price, 'inventoryLineSlot'));
  const assignment = assignAt(group, v(price, 'assignmentSlot'));
  const ownLine = collection(assignment, 'lines', v(price, 'assignmentLineSlot'));
  return and([
    slotOf(price, 'inventorySlot', 0, 63), slotOf(price, 'inventoryLineSlot'),
    exists(group), inventoryEntry(group, line, price),
    or([
      and([absent(c(price, 'ventaKey')), absent(c(price, 'assignmentSlot')), absent(c(price, 'assignmentLineSlot'))]),
      and([slotOf(price, 'assignmentSlot', 0, 63), slotOf(price, 'assignmentLineSlot'), sameAssignment(group, assignment, price),
        exists(ownLine), equal(v(ownLine, 'slot'), v(price, 'assignmentLineSlot')), equal(v(ownLine, 'priceSlot'), v(price, 'slot'))])
    ])
  ]);
}

// The term expression is derived from the reciprocal price, not stored as a
// claim. Only the preceding validated slot can contribute to this prefix.
function prefix(lines, row, field, term) {
  const slot = v(row, 'slot'), total = v(row, field);
  const previous = index(lines, '(' + slot + ' - 1)');
  const prior = v(previous, field);
  return and([
    N.integer(c(row, field)),
    '(' + term + ') >= 0',
    or([
      and([equal(slot, '0'), equal(total, term)]),
      and([slot + ' > 0', exists(previous), equal(v(previous, 'slot'), '(' + slot + ' - 1)'),
        '(' + term + ') <= ' + N.MAX + ' - ' + prior, equal(total, '(' + prior + ' + (' + term + '))')])
    ])
  ]);
}

function line({receipt, group, line: row}) {
  const price = priceAt(receipt, v(row, 'priceSlot'));
  const sold = exists(c(price, 'ventaKey'));
  const received = N.micro(c(price, 'receivedDecimal'));
  const lastExtra = v(group, 'lastExtraLineSlot');
  const lastPrice = priceAt(receipt, v(collection(group, 'lines', lastExtra), 'priceSlot'));
  const isReference = and(['!' + sold, equal(v(price, 'orderSlot'), v(group, 'referenceOrderSlot'))]);
  const choose = (condition, value) => '(' + condition + ' ? ' + value + ' : 0)';
  const entries = c(group, 'lines');
  return and([
    slotOf(row), slotOf(row, 'priceSlot'), equal(v(price, 'slot'), v(row, 'priceSlot')),
    inventoryEntry(group, row, price), v(row, 'slot') + ' <= ' + v(group, 'lastLineSlot'),
    or([sold, and([v(row, 'slot') + ' <= ' + lastExtra, v(price, 'extraIndex') + ' <= ' + v(lastPrice, 'extraIndex')])]),
    prefix(entries, row, 'prefixExistingMicro', choose(sold, N.micro(c(price, 'existingDecimal')))),
    prefix(entries, row, 'prefixSaleReceivedMicro', choose(sold, received)),
    prefix(entries, row, 'prefixExtraReceivedMicro', choose('!' + sold, received)),
    prefix(entries, row, 'prefixReferenceQuantityMicro', choose(isReference, received)),
    prefix(entries, row, 'prefixReferenceLotCents', choose(isReference, v(price, 'lotCents')))
  ]);
}

function assignmentLine({receipt, group, assignment, line: row}) {
  const price = priceAt(receipt, v(row, 'priceSlot'));
  const ownInventory = collection(group, 'lines', v(price, 'inventoryLineSlot'));
  const quantity = '(' + N.micro(c(price, 'existingDecimal')) + ' + ' + N.micro(c(price, 'receivedDecimal')) + ')';
  return and([
    slotOf(row), slotOf(row, 'priceSlot'), equal(v(price, 'slot'), v(row, 'priceSlot')),
    exists(c(price, 'ventaKey')), sameAssignment(group, assignment, price), inventoryEntry(group, ownInventory, price),
    equal(v(row, 'slot'), v(price, 'assignmentLineSlot')), v(row, 'slot') + ' <= ' + v(assignment, 'lastLineSlot'),
    N.integer(c(row, 'quantityMicro'), 1), equal(v(row, 'quantityMicro'), quantity),
    prefix(c(assignment, 'lines'), row, 'prefixQuantityMicro', v(row, 'quantityMicro'))
  ]);
}

function assignment({group, assignment: entry, sourceOld, sourceNew}) {
  const saleKey = v(entry, 'saleKey');
  const reverse = keyChild(c(group, 'assignmentBySale'), saleKey);
  const old = keyChild(c(sourceOld, 'asignaciones'), saleKey), next = keyChild(c(sourceNew, 'asignaciones'), saleKey);
  const oldSale = keyChild("root.child('sisventas/ventas')", saleKey);
  const unchanged = name => and([equal(exists(c(next, name)), exists(c(old, name))), equal(v(next, name), v(old, name))]);
  const zeroOrMissing = name => or([
    absent(c(old, name)), equal(v(old, name), '0'),
    and([c(old, name) + '.isString()', v(old, name) + '.matches(/^0([.]0{1,6})?$/)'])
  ]);
  return and([
    slotOf(entry, 'slot', 0, 63), equal(v(reverse, 'slot'), v(entry, 'slot')),
    exists(oldSale), or([absent(old), old + '.hasChildren()']),
    ...['reservado', 'consumido', 'liberado'].map(zeroOrMissing),
    N.integer(c(entry, 'quantityMicro'), 1), v(entry, 'lastLineSlot') + ' >= 0',
    G.terminal({entries:c(entry, 'lines'), last:c(entry, 'lastLineSlot'), total:c(entry, 'quantityMicro'), prefixName:'prefixQuantityMicro'}),
    equal(v(next, 'reservado'), '(' + v(entry, 'quantityMicro') + ' / 1000000)'),
    equal(v(next, 'ventaId'), '(' + c(oldSale, 'id') + '.exists() ? ' + v(oldSale, 'id') + " : '')"),
    or([and([exists(old), unchanged('consumido'), unchanged('liberado')]),
      and([absent(old), equal(v(next, 'consumido'), '0'), equal(v(next, 'liberado'), '0')])])
  ]);
}

function reference({receipt, group, sourceNew, post, operation}) {
  const ref = c(sourceNew, 'costoReferenciaStock'), last = collection(group, 'lines', v(group, 'lastExtraLineSlot'));
  const lastPrice = priceAt(receipt, v(last, 'priceSlot'));
  const order = collection(receipt, 'orders', v(group, 'referenceOrderSlot'));
  const orderKey = v(order, 'orderKey'), liveOrder = keyChild(c(post, 'sisventas/ordenes'), orderKey);
  const units = '(' + v(group, 'referenceQuantityMicro') + ' / 1000000)';
  const cost = '(' + v(group, 'referenceLotCents') + ' / 100 / ' + units + ')';
  return and([
    slotOf(group, 'referenceOrderSlot', 0, 63), v(group, 'lastExtraLineSlot') + ' >= 0',
    exists(last), equal(v(last, 'slot'), v(group, 'lastExtraLineSlot')),
    inventoryEntry(group, last, lastPrice), absent(c(lastPrice, 'ventaKey')),
    equal(v(lastPrice, 'orderSlot'), v(group, 'referenceOrderSlot')), equal(v(order, 'slot'), v(group, 'referenceOrderSlot')),
    equal(v(liveOrder, 'origen'), "'extra_stock'"), equal(v(liveOrder, 'estado'), "'recibida'"),
    N.integer(c(group, 'referenceQuantityMicro'), 1), N.integer(c(group, 'referenceLotCents'), 1),
    equal(v(ref, 'order'), orderKey), equal(v(ref, 'number'), orderKey),
    equal(v(ref, 'unit'), cost), equal(v(ref, 'stamp'), v(receipt, 'stamp')),
    equal(v(ref, 'receipt'), operation), equal(v(ref, 'basis'), "'costo_final_con_gastos'")
  ]);
}

function group({receipt, group: entry, record, sourceOld, sourceNew, post, intent}) {
  const operation = v(intent, 'operationId');
  const terminal = (total, prefixName) => G.terminal({
    entries:c(entry, 'lines'), last:c(entry, 'lastLineSlot'), total:c(entry, total), prefixName
  });
  return and([
    G.inventory({group:entry, record, sourceOld, sourceNew}),
    v(entry, 'lastLineSlot') + ' >= 0',
    slotOf(entry, 'lastExtraLineSlot', -1), v(entry, 'lastExtraLineSlot') + ' <= ' + v(entry, 'lastLineSlot'),
    terminal('existingMicro', 'prefixExistingMicro'),
    terminal('saleReceivedMicro', 'prefixSaleReceivedMicro'),
    terminal('extraReceivedMicro', 'prefixExtraReceivedMicro'),
    N.integer(c(receipt, 'stamp'), 1), v(receipt, 'stamp') + ' <= now', v(receipt, 'stamp') + ' >= now - 60000',
    absent(keyChild(c(sourceOld, 'operaciones'), operation)),
    equal(keyChild(c(sourceNew, 'operaciones'), operation) + '.val()', v(receipt, 'stamp')),
    or([
      and([equal(v(entry, 'extraReceivedMicro'), '0'), equal(v(entry, 'lastExtraLineSlot'), '-1'),
        ...['referenceOrderSlot','referenceQuantityMicro','referenceLotCents'].map(field => absent(c(entry, field)))]),
      and([v(entry, 'extraReceivedMicro') + ' > 0',
        terminal('referenceQuantityMicro', 'prefixReferenceQuantityMicro'),
        terminal('referenceLotCents', 'prefixReferenceLotCents'),
        reference({receipt, group:entry, sourceNew, post, operation})])
    ])
  ]);
}

function inventory({receipt, record, target, intent, relative, sourceOld}) {
  const entry = invAt(receipt, v(record, 'inventorySlot'));
  const own = assignAt(entry, v(target, 'assignmentSlot'));
  const saleKey = v(own, 'saleKey'), op = v(intent, 'operationId');
  const assignmentPath = field => "'asignaciones/' + " + saleKey + " + '/" + field + "'";
  const value = v(target, 'value');
  return and([
    slotOf(record, 'inventorySlot', 0, 63), equal(v(entry, 'slot'), v(record, 'inventorySlot')),
    equal(v(entry, 'path'), v(record, 'path')), equal(v(entry, 'recordSlot'), v(record, 'slot')),
    or([
      equal(relative, "'general'"), equal(relative, "'reservado'"),
      and([or([equal(relative, "'enCompra'"), equal(relative, "'consumido'")]), absent(sourceOld), equal(value, '0')]),
      and([equal(relative, "'operaciones/' + " + op), equal(value, v(receipt, 'stamp'))]),
      and([v(entry, 'extraReceivedMicro') + ' > 0',
        or(['unit','order','number','stamp','receipt','basis'].map(field => equal(relative, "'costoReferenciaStock/" + field + "'")))]),
      and([slotOf(target, 'assignmentSlot', 0, 63), exists(own), equal(v(own, 'slot'), v(target, 'assignmentSlot')),
        equal(v(keyChild(c(entry, 'assignmentBySale'), saleKey), 'slot'), v(own, 'slot')),
        or([equal(relative, assignmentPath('reservado')), equal(relative, assignmentPath('ventaId')),
          and([or([equal(relative, assignmentPath('consumido')), equal(relative, assignmentPath('liberado'))]),
            absent(keyChild(c(sourceOld, 'asignaciones'), saleKey)), equal(value, '0')])])])
    ])
  ]);
}

module.exports = Object.freeze({inventory, group, line, assignment, assignmentLine, priceLinks});
