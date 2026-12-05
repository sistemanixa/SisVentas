'use strict';

const { after, test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT || path.join(__dirname, '..'));
const Native = require(path.join(root, 'test/helpers/purchase-native-runtime.cjs'));
const Browser = require(path.join(root, 'test/helpers/purchase-native-browser.cjs'));
const Snapshot = require(path.join(root, 'js/core/purchase-source-snapshot.v1.js'));
const runtime = Native.prerequisites();
const orderPath = 'sisventas/ordenes/order';
const mirrorPath = 'sisventas/compras_resumen/ordenes/order';
const provider = { nombre: 'Proveedor ficticio', activo: true, pais: 'Argentina' };

function seed(repeated) {
  const first = { codigo: 'P1', productoKey: 'p1', descripcion: 'Primera fila', cantidadOrdenada: 1,
    cantidadRecibida: 0, costoUnitario: 17, subtotal: 17, unidad: 'Unidad',
    imagenUrl: 'https://example.test/fixture-first.png', proveedorUrl: 'https://example.test/primero' };
  const second = { ...first, codigo: repeated ? 'P1' : 'P2', productoKey: repeated ? 'p1' : 'p2',
    descripcion: 'Segunda fila', cantidadOrdenada: 2, costoUnitario: 29, subtotal: 58,
    imagenUrl: 'https://example.test/fixture-second.png', proveedorUrl: 'https://example.test/segundo' };
  const products = { p1: { codigo: 'P1', nombre: 'Catálogo 1' }, p2: { codigo: 'P2', nombre: 'Catálogo 2' } };
  const stock = quantity => ({ general: 7, reservado: 0, consumido: 0, enCompra: quantity });
  return {
    ordenes: { order: { numero: 'OC-1221', origen: 'manual', estado: 'borrador', moneda: 'ARS',
      proveedor: 'Proveedor histórico', proveedorKey: 'provider', fecha: '2026-12-05',
      total: 75, monto: 75, items: [first, second] } },
    productos: products, proveedores: { provider },
    inventario_operativo: { p1: stock(repeated ? 3 : 1), p2: stock(repeated ? 0 : 2) }
  };
}

let emulator;
function sharedEmulator() {
  emulator ??= Native.openEmulator({runtime});
  return emulator;
}
after(async () => {
  const native = await emulator?.catch(() => undefined);
  await native?.close();
});

const options = { concurrency: false, timeout: 240000, skip: runtime.missing.length ? runtime.missing.join('; ') : false };
for (const repeated of [false, true]) {
  test('historical manual order preserves row identity, repeated SKU=' + repeated, options, async t => {
    const originals = seed(repeated);
    const f = await Native.create({ runtime, originals, native: await sharedEmulator() });
    let ui;
    try {
      ui = await Browser.purchaseNativeBrowser({
        native: f.native, issuer: f.issuer, projector: f.projector, sourceRoot: root,
        preview: true, holdProject: false, orderKey: 'order',
        masters: { products: originals.productos, providers: [{ ...provider, fbKey: 'provider' }] }
      });
      const { page } = ui;
      const form = page.locator('#oc-manual-modal');
      await page.waitForFunction(() => SisVentasCompras.state.loaded.ordenes &&
        SisVentasCompras.state.purchaseCommercialPending === false);
      await page.locator('#origin').click();
      const detail = page.locator('#oc-order-modal');
      const edit = detail.getByRole('button', { name: 'Editar', exact: true });
      const before = await f.native.get(orderPath);
      const beforeEachSave = [];
      async function save(removeFirst) {
        beforeEachSave.push(await f.native.get(orderPath));
        const noticeCount = () => page.evaluate(() => notes.filter(note => note === 'Orden actualizada.').length);
        const priorNotices = await noticeCount();
        await edit.click();
        await form.waitFor({ state: 'visible' });
        if (removeFirst) await form.locator('[onclick="ocQuitarItemManualV2(0)"]').click();
        await form.locator('#oc-manual-save').click();
        await form.waitFor({ state: 'hidden', timeout: 45000 });
        await page.waitForFunction(prior => SisVentasCompras.state.manualSaveTask === null &&
          notes.filter(note => note === 'Orden actualizada.').length > prior, priorNotices, { timeout: 45000 });
        assert.equal(await noticeCount(), priorNotices + 1);
      }
      await save(false);
      assert.deepEqual((await f.native.get(orderPath)).items, before.items);
      await save(true);
      const after = await f.native.get(orderPath);
      assert.deepEqual(after.items, [before.items[1]]);
      assert.equal(after.proveedor, before.proveedor);
      assert.equal(after.total, 58);
      const mirror = await f.native.get(mirrorPath);
      assert.equal(mirror.items[0].proveedorUrl, before.items[1].proveedorUrl);
      assert.equal(Object.hasOwn(mirror.items[0], 'imagenUrl'), false);
      assert.equal(await f.native.get('sisventas/inventario_operativo/p1/enCompra'), repeated ? 2 : 0);
      assert.equal(await f.native.get('sisventas/inventario_operativo/p2/enCompra'), repeated ? 0 : 2);
      assert.equal(ui.commits.length, 2);
      for (const [index, id] of ui.commits.entries()) {
        const request = await f.native.get('sv_purchase_requests/' + id);
        assert.equal(request.kind, 'edit-order');
        const snapshot = beforeEachSave[index];
        assert.equal(request.input.expectedHash, await Snapshot.digest(snapshot));
        assert.deepEqual(request.input.items.map(item => item.sourceIndex), index ? [1] : [0, 1]);
        for (const item of request.input.items) {
          assert.equal(item.sourceHash, await Snapshot.digest(snapshot.items[item.sourceIndex]));
          assert.equal(Object.hasOwn(item, 'imagenUrl') || Object.hasOwn(item, 'proveedorUrl'), false);
        }
        assert.equal(await f.native.get('sv_purchase_pending/' + id), null);
      }
      assert.deepEqual(ui.errors, []);
      assert.equal(await page.evaluate(() => httpWrites), 0);
    } finally {
      let reuse = false;
      try { if (ui) { await ui.close(); reuse = true; } }
      finally { t.diagnostic(JSON.stringify(await f.close({reuse}))); }
    }
  });
}

test('wrong source index/hash cannot issue an approved edit or commit any business state', options, async t => {
  const f = await Native.create({ runtime, originals: seed(true), native: await sharedEmulator() });
  try {
    const before = await f.native.get('sisventas');
    const approvalPath = id => 'sv_purchase_approvals/' + id;
    for (const [index, sourceHash] of [[0, await Snapshot.digest(before.ordenes.order.items[1])], [1, 'f'.repeat(64)]]) {
      const operationId = 'wrong_manual_identity_' + index;
      await assert.rejects(f.commit('edit-order', { orderKey: 'order', providerKey: 'provider', date: '2026-12-05',
        items: [{ productKey: 'p1', quantity: 2, unitCost: 29, sourceIndex: index, sourceHash }]
      }, orderPath, { operationId }));
      assert.equal((await f.native.get('sv_purchase_requests/' + operationId))?.kind, 'edit-order');
      assert.equal((await f.native.get(approvalPath(operationId)))?.status, 'rejected');
      assert.equal(await f.native.get('sv_purchase_receipts/' + operationId), null);
      assert.equal(await f.native.get('sv_purchase_changes/' + operationId), null);
      assert.equal(await f.native.get('sv_purchase_pending/' + operationId), null);
      assert.deepEqual(await f.native.get('sisventas'), before);
    }
    assert.equal(f.metrics.sdkBusinessCommits, 0);
  } finally { t.diagnostic(JSON.stringify(await f.close())); }
});
