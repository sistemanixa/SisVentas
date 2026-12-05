'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {test} = require('node:test');
const source = process.env.SV_PURCHASE_SOURCE_ROOT || path.resolve(__dirname, '..');
const {plan} = require(path.join(source, 'cotizador/purchase-manual-order-plan'));
const {sourceDigest} = require(path.join(source, 'cotizador/sale-financial-dependencies-model'));

function item(productoKey, suffix, qty, cost) {
  return {
    productoKey, codigo: 'P-' + productoKey, descripcion: 'Original ' + suffix,
    unidad: 'Caja', cantidadOrdenada: qty, cantidadRecibida: 0,
    costoUnitario: cost, subtotal: qty * cost,
    proveedorUrl: 'https://example.invalid/proveedor/' + suffix,
    imagenUrl: 'https://example.invalid/imagen/' + suffix,
  };
}

function fixture(repeated) {
  const deleted = item(repeated ? 'b' : 'a', 'primera', 1, 12);
  const survivor = item('b', 'segunda', 2, 20);
  const order = {
    numero:'OC-0042', origen:'manual', estado:'borrador', proveedor:'Proveedor acordado',
    proveedorKey:'provider', items:[deleted, survivor], total:52, monto:52,
    creadoPorUid:'creador', ts:500,
  };
  const input = {
    operationId:'edit_remove_first', orderKey:'manual_fixture', order, providerKey:'provider',
    items:[{productKey:'b', quantity:2, unitCost:20, sourceIndex:1, sourceHash:sourceDigest(survivor)}],
    products:{b:{codigo:'P-b', nombre:'Nombre actual del catálogo', activo:true}},
    inventory:repeated ? {b:{general:9, reservado:1, enCompra:3}}
      : {a:{general:9, reservado:1, enCompra:1}, b:{general:4, reservado:0, enCompra:2}},
    stamp:1000, actor:'admin', date:'2026-12-05',
  };
  return {input, survivor};
}

function verifySurvivor(repeated) {
  const {input, survivor} = fixture(repeated);
  const before = structuredClone(input);
  const result = plan(input);
  assert.deepEqual(input, before);
  assert.equal(result.order.proveedor, 'Proveedor acordado');
  assert.equal(result.order.total, 40);
  const removedProduct = repeated ? 'b' : 'a';
  assert.deepEqual(result.inventory, {
    [removedProduct]: {...input.inventory[removedProduct], enCompra:repeated ? 2 : 0,
      operaciones:{edit_remove_first:1000}},
  });
  assert.deepEqual(result.order.items, [survivor], 'must preserve the exact original survivor');
}

test('quitar la primera fila conserva la segunda aunque cambie de posición y de SKU respecto al índice anterior', () => {
  verifySurvivor(false);
});

test('quitar la primera de dos filas del mismo SKU conserva el snapshot de la segunda', () => {
  verifySurvivor(true);
});

test('un índice correcto con la huella de otra fila rechaza la edición', () => {
  const {input} = fixture(true);
  input.items[0].sourceHash = sourceDigest(input.order.items[0]);
  assert.throws(() => plan(input), {statusCode:409});
});

test('una selección no puede duplicar el original ni reutilizarlo para otro SKU', () => {
  for (const mutate of [
    input => input.items.push({...input.items[0]}),
    input => { input.items[0].productKey = 'a'; },
    input => { delete input.items[0].sourceIndex; },
    input => { input.items[0].sourceIndex = 9; },
  ]) {
    const {input} = fixture(false);
    mutate(input);
    assert.throws(() => plan(input), {statusCode:409});
  }
});

test('sin selección explícita sólo se acepta la misma secuencia de SKUs únicos', () => {
  const {input} = fixture(false);
  const bare = row => ({productKey:row.productoKey, quantity:row.cantidadOrdenada, unitCost:row.costoUnitario});
  input.items = input.order.items.map(bare);
  assert.deepEqual(plan(input).order.items, input.order.items);
  input.items.reverse();
  assert.throws(() => plan(input), {statusCode:409});
  input.items = [bare(input.order.items[1])];
  assert.throws(() => plan(input), {statusCode:409});
  const duplicate = fixture(true).input;
  duplicate.items = duplicate.order.items.map(bare);
  assert.throws(() => plan(duplicate), {statusCode:409});
});

test('una fila nueva del mismo SKU necesita intención explícita y catálogo propio', () => {
  const {input} = fixture(false);
  input.items.push({productKey:'b',quantity:1,unitCost:19});
  assert.throws(() => plan(input), {statusCode:409});
  input.items[1].newRow = true;
  const result = plan(input);
  assert.equal(result.order.items[1].descripcion, input.products.b.nombre);
  assert.equal(Object.hasOwn(result.order.items[1], 'newRow'), false);
  assert.equal(Object.hasOwn(result.order.items[1], 'proveedorUrl'), false);
  delete input.products.b;
  assert.throws(() => plan(input), {statusCode:409});
});

test('un subtotal histórico se mantiene y una edición deliberada sólo cambia los importes editados', () => {
  const {input, survivor} = fixture(false);
  survivor.subtotal = 39.987;
  input.items[0].sourceHash = sourceDigest(survivor);
  assert.deepEqual(plan(input).order.items, [survivor]);
  assert.equal(plan(input).order.total, 39.99);
  input.items[0].unitCost = 25;
  assert.deepEqual(plan(input).order.items, [{...survivor,costoUnitario:25,subtotal:50}]);
  input.items[0].quantity = 3;
  assert.deepEqual(plan(input).order.items, [{...survivor,cantidadOrdenada:3,costoUnitario:25,subtotal:75}]);
  delete input.products.b;
  assert.throws(() => plan(input), {statusCode:409});
});

test('BusinessPlanner usa el mismo selector para precargar catálogo y valida el snapshot completo', async () => {
  const {plan:business} = require(path.join(source, 'cotizador/purchase-business-planner'));
  const {input, survivor} = fixture(false);
  const orderPath = 'sisventas/ordenes/' + input.orderKey;
  const request = {schema:1,operationId:input.operationId,kind:'edit-order',input:{
    orderKey:input.orderKey,providerKey:input.providerKey,date:input.date,items:input.items,
    expectedHash:sourceDigest(input.order),
  }};
  const reads = [];
  const record = {[orderPath]:input.order,'sisventas/inventario_operativo/a':input.inventory.a,
    'sisventas/inventario_operativo/b':input.inventory.b,'sisventas/productos/b':input.products.b};
  const args = {request,actor:input.actor,stamp:input.stamp,read:async key => {
    reads.push(key);
    return structuredClone(record[key] ?? null);
  }};
  assert.deepEqual((await business(args)).records[0].after.items, [survivor]);
  assert.equal(reads.includes('sisventas/productos/b'), false);
  input.items[0].quantity = 3;
  assert.equal((await business(args)).records[0].after.items[0].cantidadOrdenada, 3);
  assert.equal(reads.includes('sisventas/productos/b'), true);
  input.order.proveedor = 'Cambio concurrente';
  await assert.rejects(business(args), {statusCode:409});
});
