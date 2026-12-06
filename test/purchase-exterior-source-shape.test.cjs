'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Shape = require('../cotizador/purchase-exterior-source-shape');
const Financial = require('../cotizador/sale-financial-dependencies-model');
const Graph = require('../cotizador/sale-delete-target-index');
const Money = require('../cotizador/commercial-models/commercial-money.v1');
const path = 'sisventas/ventas/venta_1';

test('costos densos conservan decimales explícitos, redondean sólo fallback y coinciden con el RAW', () => {
  const sale = {
    _svReadRevision: 7,
    items: [
      {costoTotalCompra: '0.004'},
      {costoTotalCompra: '0.004'},
      {qty: '1.25', cantidad: 1.25, costoUnitarioPresupuestado: '10.004', costoUnitarioCompra: 99}
    ],
    pagos: [{id: 'pago'}]
  };
  const before = structuredClone(sale);
  const expected = {
    schema: 1, domain: 'ventas', key: 'venta_1', path, sourceHash: Financial.sourceDigest(sale),
    sourceRevision: 7, dense: true, itemsCount: 3, canonicalCostMicro: 12518000, costPolicy: 'sale-cost-micro-v1'
  };
  assert.deepEqual(Shape.image(path, sale), expected);
  assert.equal(expected.sourceHash, Graph.image(path, sale).sourceHash);
  assert.equal(Money.amount(expected.canonicalCostMicro / 1000000), Money.sum(['0.004', '0.004', 12.51]));
  assert.deepEqual(sale, before);
  assert.equal(Shape.recordPath(path), Shape.ROOT + '/' + Financial.digest(path));
  assert.equal(Shape.image(path, {items: [{qty: 1, costoUnitarioCompra: 0}]}).sourceRevision, 0);
});

test('formas no densas o costos fuera de la semántica del modelo no generan baseline', () => {
  const item = {qty: 1, costoUnitarioCompra: 10};
  const hole = [item, , item];
  const extraKey = [item];
  extraKey.link = item;
  const invalid = [
    {items: {0: item, 1: item}}, {items: hole}, {items: extraKey}, {items: [null, item]},
    {items: []}, {items: [item], _svReadRevision: '1'}, {items: [{qty: 1}]},
    {items: [{qty: 1, cantidad: '2', costoUnitarioCompra: 10}]},
    {items: [{qty: '01', costoUnitarioCompra: 10}]},
    {items: [{costoTotalCompra: '0.1234567'}]},
    {items: Array.from({length: 1001}, () => item)},
    {items: Array.from({length: 3}, () => ({costoTotalCompra: 4000000000}))}
  ];
  for (const sale of invalid) assert.equal(Shape.image(path, sale), null);
  assert.equal(Shape.image('sisventas/ordenes/venta_1', {items: [item]}), null);
  assert.equal(Shape.image(path, {items: Array.from({length: 1000}, () => item)}).itemsCount, 1000);
});

test('la proyección mantiene sólo nodos de venta elegibles y retira baselines vencidas o eliminadas', () => {
  const sale = {items: [{costoTotalCompra: 10}]};
  const [target, clear, removed] = [1, 2, 3].map(i => Shape.recordPath('sisventas/ventas/venta_' + i));
  const patch = Shape.patchForChanges([
    {path, before: null, after: sale},
    {path: 'sisventas/ordenes/venta_1', before: null, after: sale},
    {path: 'sisventas/ventas/venta_2', before: sale, after: {...sale, items: {0: sale.items[0]}}},
    {path: 'sisventas/ventas/venta_3', before: sale, after: null}
  ]);
  assert.deepEqual(patch, {[target]: Shape.image(path, sale), [clear]: null, [removed]: null});
  assert.ok(Object.entries(patch).every(([target, value]) => Shape.isProjectionEntry(target, value)));
  for (const value of [
    {...patch[target], path: 'sisventas/ventas/distinta'},
    {...patch[target], userValue: 1},
    {...patch[target], dense: false},
    {...patch[target], canonicalCostMicro: Number.MAX_SAFE_INTEGER + 1},
    {...patch[target], sourceHash: 'hash'}
  ]) assert.equal(Shape.isProjectionEntry(target, value), false);
  assert.equal(Shape.isProjectionEntry(target + '/sourceHash', null), false);
  assert.equal(Shape.isProjectionEntry(target + '\n', null), false);
  assert.throws(() => Shape.patchForChanges([{path, after: sale}, {path, after: sale}]));
});

test('listas densas y fuentes conjuntas comparten el namespace de baselines sin costos de venta', () => {
  const sourcePath = 'sisventas/listas_materiales/lista_1';
  const row = {productoKey: 'P', cantidadNecesaria: 1};
  const sources = [{listId: 'hija_a', ventaFbKey: 'venta_a'}, {listId: 'hija_b', ventaFbKey: 'venta_b'}];
  const original = {_svReadRevision: 9, origen: 'conjunta', items: [row, row], sources};
  const shape = Shape.image(sourcePath, original), target = Shape.recordPath(sourcePath);
  assert.deepEqual(shape, {
    schema: 1, domain: 'listas_materiales', key: 'lista_1', path: sourcePath, sourceRevision: 9,
    sourceHash: Graph.image(sourcePath, original).sourceHash, dense: true, itemsCount: 2,
    sourcesDense: true, sourcesCount: 2
  });
  assert.equal(target.split('/').at(-1), Graph.recordPath(sourcePath).split('/').at(-1));
  assert.deepEqual(Shape.patchForChanges([{path: sourcePath, after: original}]), {[target]: shape});
  assert.equal(Shape.isProjectionEntry(target, shape), true);
  assert.equal(Shape.isProjectionEntry(target, {...shape, canonicalCostMicro: 0}), false);
  assert.equal(Shape.isProjectionEntry(target, {...shape, sourcesCount: 21}), false);
  assert.equal(Shape.isProjectionEntry(target, {...shape, sourcesDense: false}), false);

  const single = {origen: 'venta', items: [row]};
  assert.equal(Shape.image(sourcePath, single).sourcesCount, 0);
  assert.equal(Shape.image(sourcePath, {...single, sources: []}).sourcesCount, 0);
  assert.equal(Shape.image(sourcePath, {...single, sources}), null);
  for (const items of [undefined, null, []]) {
    const stock = items === undefined ? {origen: 'stock_paraguay'} : {origen: 'stock_paraguay', items};
    const emptyShape = Shape.image(sourcePath, stock);
    assert.equal(emptyShape.itemsCount, 0);
    assert.equal(emptyShape.sourcesCount, 0);
    assert.equal(Shape.isProjectionEntry(target, emptyShape), true);
  }
});

test('una lista incompleta, un mapa o una fila que desaparece en RTDB no generan baseline', () => {
  const sourcePath = 'sisventas/listas_materiales/lista_1';
  const row = {productoKey: 'P'}, source = {listId: 'hija_a'};
  for (const list of [
    {origen: 'stock_paraguay', items: {}},
    {origen: 'venta', items: []},
    {origen: 'venta', items: [row, , row]},
    {origen: 'venta', items: {0: row}},
    {origen: 'venta', items: [row, {omitido: null}]},
    {origen: 'conjunta', items: [row]},
    {origen: 'conjunta', items: [row], sources: {0: source}},
    {origen: 'conjunta', items: [row], sources: [source, , source]},
    {origen: 'conjunta', items: [row], sources: [source, {}]},
    {origen: 'conjunta', items: [row], sources: Array.from({length: 21}, () => source)}
  ]) assert.equal(Shape.image(sourcePath, list), null);
});
