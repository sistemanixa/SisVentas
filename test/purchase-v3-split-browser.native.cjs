'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');

const sourceRoot = path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT || path.join(__dirname, '..'));
const load = file => require(path.join(sourceRoot, 'test/helpers', file));
const runtime = load('purchase-native-runtime.cjs');
const setup = runtime.prerequisites();

test('browser recovers a historical child through Firebase SDK', {
  timeout: 240000,
  skip: setup.missing.length ? setup.missing.join('; ') : false
}, async t => {
  const { getPurchaseSource } = load('purchase-split-local-fixture.cjs');
  const { purchaseNativeBrowser } = load('purchase-native-browser.cjs');
  const input = getPurchaseSource();
  input.proveedores.provider.pais = 'Paraguay';
  // The current linked quote differs deliberately from the captured split base.
  input.productos.product.proveedores = [{proveedorKey:'provider',nombre:'Proveedor ficticio',
    precio:9000,monedaOriginal:'USD',precioOriginal:9,dolarUsado:1000,disponibilidad:'disponible'}];
  input.config = { tipoCambio: { oficial: 1000 } };
  const splitId='split_ficticio_001';
  for(const row of Object.values(input.listas_materiales))Object.assign(row,{_svReadRevision:1,_svReadOperation:'fixture_initial'});
  const {joint,A,B}=input.listas_materiales;
  const prior=require('../cotizador/purchase-preparation-split-plan').plan({
    jointKey:'joint',joint,children:{A,B},ordersByList:{joint:{},A:{},B:{}},
    coverageRevision:1,operationId:splitId,stamp:Date.now()-1000,actor:'fixture_admin'
  });
  for(const row of prior.records){
    const next=require('../cotizador/operational-read-model').plan(row.path,row.before,row.after,splitId)[row.path];
    input.listas_materiales[row.path.split('/').at(-1)]={...next,_svReadOperation:splitId};
  }
  const f = await runtime.create({ originals: input });
  let ui;const projected=[],issued=[];
  try {
    const joint = f.raw.require('./purchase-relations-projector').create({
      guard: f.backend.guard, store: f.backend.store,
      stageProjection: ({ scope, plan }) => scope.projectPurchaseRelations(plan),
      actor: operationId => ({
        uid: 'sv-labor-service', mode: 'server', operation: 'purchase-relations-project',
        opId: 'purchase_projection_' + operationId, input: { operationId }
      })
    });
    const dispatcher = f.raw.require('./purchase-change-dispatcher').create({
      store: f.backend.store, joint, commercial: f.projector, enabled: true
    });
    ui = await purchaseNativeBrowser({
      sourceRoot, native: f.native, preview: true, holdProject: false,
      issuer: { async process(id) { issued.push(id); return f.issuer.process(id); } },
      projector: { async process(id) { const result = await dispatcher.process(id); projected.push(id); return result; } },
      masters: {
        products: input.productos, exchangeRates: input.config.tipoCambio,
        providers: Object.entries(input.proveedores).map(([fbKey, row]) => ({ fbKey, ...row })),
        sales: Object.entries(input.ventas).map(([fbKey, row]) => ({ fbKey, ...row }))
      }
    });
    const { page } = ui;
    const get = key => f.native.get(key);
    const list = key => get('sisventas/listas_materiales/' + key);
    const planner = page.locator('#py-planner');
    const dialog = page.locator('.sv-system-dialog-overlay');
    const choose = name => dialog.getByRole('button', { name, exact: true }).click();
    const open = async key => {
      if(key==='joint')return page.locator(`#balance-compra-content button[onclick="abrirBalanceCompra('${key}')"]:visible`).click();
      await page.getByRole('button', { name: 'Órdenes', exact: true }).click();
      await page.getByRole('button', { name: 'Listas de materiales', exact: true }).click();
      return page.locator(`#oc2-lists-table tr[onclick="ocAbrirListaMateriales('${key}')"]`)
        .getByRole('button', { name: 'Ver detalle', exact: true }).click();
    };
    const initial = await get('sisventas');
    const initialRequests = await get('sv_purchase_requests');
    await page.waitForFunction(() => SisVentasCompras.state.loaded.listas_materiales &&
      SisVentasCompras.state.purchaseCommercialPending === false);
    await page.getByRole('button', { name: 'Balance de compra', exact: true }).click();
    assert.deepEqual(await get('sv_purchase_requests'), initialRequests);
    assert.deepEqual(ui.commits, []);
    const child = await list('A');
    assert.equal(child.splitBase.operationId, splitId);
    assert.equal(child.splitBase.jointKey, 'joint');
    assert.equal(child.compraConjuntaId, undefined);
    assert.equal((await list('B')).splitBase.operationId, splitId);

    // The separated child is a local material list until its base is materialized.
    // Open it through the real Orders/List entry, not the exterior-only Balance.
    await open('A');
    await dialog.getByText('Esta preparación fue separada', { exact: false }).waitFor();
    await choose('Confirmar');
    await planner.waitFor({ state: 'visible', timeout: 45000 });
    const visiblePrice=planner.locator('[data-field="agreed"]').first();
    const visibleQuantity=planner.locator('[data-field="requestedQty"]').first();
    await visiblePrice.waitFor({state:'visible'});
    await visibleQuantity.waitFor({state:'visible'});
    assert.equal(Number(await visiblePrice.inputValue()),1);
    assert.equal(Number(await visibleQuantity.inputValue()),2);
    const materializeId = ui.commits[0];
    assert.ok(materializeId && materializeId !== splitId);
    assert.equal(await get('sv_purchase_pending/' + materializeId), null);
    assert.equal((await get('sv_purchase_requests/' + materializeId)).kind, 'materialize-split');
    const after = await list('A');
    assert.equal(after.splitBase, undefined);
    assert.equal(after.simuladorParaguay.version, 6);
    assert.equal(after.simuladorParaguay.materializedSplitBaseId, splitId);
    assert.equal(after.simuladorParaguay.materializedSplitBaseRevision, child.splitBase.revision);
    assert.equal(Number(after.simuladorParaguay.rows[0].agreed), 1);
    assert.equal(Number(after.simuladorParaguay.rows[0].qty), 2);
    assert.equal((await list('B')).splitBase.operationId, splitId);
    assert.deepEqual(await get('sisventas/ventas'), initial.ventas);
    assert.deepEqual(await get('sisventas/inventario_operativo'), initial.inventario_operativo);
    assert.deepEqual(projected, [materializeId]);
    assert.deepEqual(issued, [materializeId]);
    assert.deepEqual(ui.errors, []);
    assert.deepEqual(ui.unexpectedHttp, []);
    assert.equal(await page.evaluate(() => httpWrites), 0);
  } catch(error) {
    if(ui)t.diagnostic(JSON.stringify({commits:ui.commits,issued,projected,errors:ui.errors.map(e=>e.message),browser:await ui.page.evaluate(()=>({notes,sdkFailures,status:document.querySelector('#py-planner [role=status]')?.textContent})).catch(()=>null)}));
    throw error;
  } finally {
    try { await ui?.close(); } finally { t.diagnostic(JSON.stringify(await f.close())); }
  }
});
