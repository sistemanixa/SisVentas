'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { digest } = require('../cotizador/labor-guard');
const Payments = require('../cotizador/payment-membership-index');
const { create } = require('./helpers/sale-delete-native-http-lab.cjs');

const otPath = 'sisventas/ordenes_trabajo/ot';
const salePath = 'sisventas/ventas/sale';
const inventoryPath = 'sisventas/inventario_operativo/product';
const checklistPath = 'sv_ot_checklists/ot';
const correctionId = 'mfix_' + 'a'.repeat(32);
const originalItem = { cod: 'LAB', productoKey: 'product', qty: 1, punit: 100,
  sub: 100, disc: 0, costoUnitarioCompra: 20 };
const delivered = { ...originalItem, vendida: 1, entregada: 1, instalada: 1,
  custodiaActiva: true, stockRegistro: 'movimiento-ficticio' };
const originalAudit = { fecha: '2026-11-26', usuario: 'Admin ficticio', accion: 'Cierre guardado' };
const correctionAudit = { fecha: '2026-12-03', usuario: 'Admin ficticio', accion: 'Corrección comercial' };

function rows(quantity = 1) {
  const item = { ...originalItem, qty: quantity, punit: 60, sub: 60 * quantity,
    costoUnitarioCompra: 20, costoTotalCompra: 20 * quantity, correccionMaterialId: correctionId, correccionMaterialOTKey: 'ot' };
  const material = {
    correccionMaterialId: correctionId, correccionMaterialOTKey: 'ot', cod: item.cod,
    productoKey: item.productoKey, desc: 'Producto ficticio', qty: item.qty, vendida: item.qty,
    cantidad: item.qty, punit: item.punit, sub: item.sub, adicionalOT: true,
    origen: 'adicional_ot', destinoVenta: 'original', ventaDestinoId: 'V-TEST', ventaDestinoFbKey: 'sale',
    entregada: 0, instalada: 0, devueltaPendiente: 0, devuelta: 0, enTecnico: 0,
    danada: 0, faltante: 0, custodiaActiva: false, custodiaClasificada: false
  };
  return { item, material };
}

async function lab(t, { role = 'admin', payment = false, financial = {}, reverseLink = 'ot' } = {}) {
  const f = await create({
    mode: 'targeted',
    input: {
      ventas: { sale: {
        id: 'V-TEST', clienteFbKey: 'client', responsableUid: 'u', otId: reverseLink,
        items: [originalItem], subtotal: 100, total: 100, iva: 0, descuento: 0,
        conIva: false, estadoInst: 'instalado', audit: [originalAudit], ...financial
      } },
      ordenes_trabajo: { ot: {
        id: 'OT-TEST', ventaId: 'V-TEST', ventaFbKey: 'sale', estado: 'completada',
        clienteFbKey: 'client', responsableUid: 'u', materiales: [delivered],
        firmaClienteUrl: 'firma-ficticia', fechaCierre: '2026-11-26', audit: [originalAudit]
      } },
      inventario_operativo: { product: { general: 5 } },
      pagos: payment ? { pago: { ventaFbKey: 'sale', monto: 100 } } : {}
    }
  });
  t.after(() => f.close());
  const permissions = f.get('sv_permisos/admin');
  permissions.acciones.ot.corregirMateriales = true;
  permissions.acciones.ventas.editar = true;
  f.set('sv_permisos/' + role, permissions);
  f.set('sv_chat_roles/u/rol', role);
  f.set(checklistPath, { revision: 4, checks: { preparacion: [true] } });
  f.actor = await f.gateway.authorize({
    method: 'POST', url: '/laboral/escritura', headers: { authorization: 'Bearer FICTITIOUS_DELETE_LAB' }
  });
  return f;
}

function command(f, quantity, id = 'fictitious-correction-create') {
  const { item, material } = rows(quantity);
  const sale = f.get(salePath), ot = f.get(otPath);
  const audit = entries => [...entries, correctionAudit];
  return { id, kind: 'atomic', path: '',
    expectedHashes: { [otPath]: digest(ot), [salePath]: digest(sale) },
    value: {
      [otPath + '/materiales']: quantity ? [delivered, material] : [delivered],
      [otPath + '/audit']: audit(ot.audit),
      [salePath + '/items']: quantity ? [originalItem, item] : [originalItem],
      [salePath + '/audit']: audit(sale.audit),
      [salePath + '/subtotal']: 100 + item.sub,
      [salePath + '/total']: 100 + item.sub,
      [salePath + '/iva']: 0,
      [salePath + '/descuento']: 0
    }
  };
}

function assertOriginals(f) {
  assert.deepEqual(f.get(otPath).materiales[0], delivered);
  assert.deepEqual(f.get(salePath).items[0], originalItem);
  assert.equal(f.get(otPath).estado, 'completada');
  assert.equal(f.get(otPath).firmaClienteUrl, 'firma-ficticia');
  assert.equal(f.get(otPath).fechaCierre, '2026-11-26');
  assert.equal(f.get(salePath).estadoInst, 'instalado');
  assert.deepEqual(f.get(inventoryPath), { general: 5 });
  assert.deepEqual(f.get(checklistPath), { revision: 4, checks: { preparacion: [true] } });
}

test('admin agrega, cambia cantidad y retira una corrección en la misma OT y venta sin tocar entregas', async t => {
  const f = await lab(t);
  const add = command(f, 1);
  assert.equal((await f.gateway.write(f.actor, add)).committed, true);
  assert.equal((await f.gateway.write(f.actor, add)).committed, true);
  assert.equal(f.commits.length, 1);
  assert.equal(f.get(salePath).total, 160);
  assert.equal(f.get(otPath).materiales[1].entregada, 0);
  assert.equal(f.get(otPath).materiales[1].correccionMaterialId, correctionId);
  assert.equal(f.get(salePath).items[1].cod, f.get(salePath).items[0].cod);
  assertOriginals(f);

  assert.equal((await f.gateway.write(f.actor, command(f, 2, 'fictitious-correction-edit'))).committed, true);
  assert.equal(f.get(salePath).total, 220);
  assert.equal(f.get(salePath).items[1].qty, 2);
  assert.equal(f.get(otPath).materiales[1].vendida, 2);
  assertOriginals(f);

  assert.equal((await f.gateway.write(f.actor, command(f, 0, 'fictitious-correction-remove'))).committed, true);
  assert.equal(f.commits.length, 3);
  assert.equal(f.get(salePath).total, 100);
  assert.equal(f.get(otPath).materiales.length, 1);
  assert.equal(f.get(salePath).items.length, 1);
  assert.equal(f.get(otPath).audit.length, 4);
  assertOriginals(f);
  assert.equal(f.metrics().collectionReads, 0);
});

test('rol administrativo y admin con el permiso deshabilitado no modifican la OT', async t => {
  for (const role of ['administrativo', 'admin']) {
    const f = await lab(t, { role });
    if (role === 'admin') f.set('sv_permisos/admin/acciones/ot/corregirMateriales', false);
    await assert.rejects(f.gateway.write(f.actor, command(f, 1)), { code: 'SV_OT_CLOSED_PRODUCTS_FORBIDDEN' });
    assert.equal(f.commits.length, 0);
  }
});

test('reemplazar material instalado, cambiar custodia o tocar otro registro es rechazado', async t => {
  const f = await lab(t);
  const alter = [
    body => { body.value[otPath + '/materiales'][0] = { ...delivered, productoKey: 'otro' }; },
    body => { body.value[otPath + '/materiales'][1].entregada = 1; },
    body => { body.value[otPath + '/materiales'][1].stockRegistro = 'movimiento-ficticio'; },
    body => { body.value[otPath + '/estado'] = 'pendiente'; },
    body => { body.value[checklistPath] = { revision: 5 }; },
    body => { body.value[salePath + '/items'][1].correccionMaterialOTKey = 'ajena'; }
  ];
  for (const change of alter) {
    const body = command(f, 1);
    change(body);
    await assert.rejects(f.gateway.write(f.actor, body));
    assert.equal(f.commits.length, 0);
    assertOriginals(f);
  }
});

test('bloquea cuando faltan comparación, vínculo, cobertura de pagos o apertura comercial', async t => {
  const setup = [
    { input: {}, change: (_, body) => { delete body.expectedHashes[otPath]; }, message: /Falta verificar/ },
    { input: { reverseLink: 'ajena' }, message: /vínculo/ },
    { input: { payment: true }, message: /cobros/ },
    { input: { financial: { factura: { cae: 'FICTICIO' } } }, message: /definición comercial/ },
    { input: {}, change: f => f.set(Payments.COVERAGE_PATH, null), message: /cobertura/ }
  ];
  for (const { input, change, message } of setup) {
    const f = await lab(t, input);
    const body = command(f, 1);
    change?.(f, body);
    await assert.rejects(f.gateway.write(f.actor, body), message);
    assert.equal(f.commits.length, 0);
  }
});

test('revocar el permiso o modificar la OT durante la confirmación evita el commit', async t => {
  for (const path of ['sv_permisos/admin', otPath]) {
    const f = await lab(t);
    let reads = 0;
    f.control.beforeRead = read => {
      if (read !== path || ++reads !== 2) return;
      if (path === otPath) f.set(otPath + '/observaciones', 'Edición concurrente');
      else f.set(path + '/acciones/ventas/editar', false);
    };
    await assert.rejects(f.gateway.write(f.actor, command(f, 1)), /permiso|cambió|cambiaron/);
    assert.equal(f.commits.length, 0);
    assert.ok(reads >= 2);
  }
});

test('cambiar cantidad no puede ocultar un reemplazo del costo confirmado', async t => {
  const f = await lab(t);
  await f.gateway.write(f.actor, command(f, 1));
  const body = command(f, 2, 'fictitious-correction-cost');
  body.value[salePath + '/items'][1].costoTotalCompra = 2;
  await assert.rejects(f.gateway.write(f.actor, body), /costo histórico/);
  assert.equal(f.commits.length, 1);
  assert.equal(f.get(salePath).items[1].costoTotalCompra, 20);
});
