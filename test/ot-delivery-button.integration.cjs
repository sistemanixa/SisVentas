'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright');
const { start } = require('./fixtures/commercial-full-app.cjs');
const { apply } = require('./helpers/labor-ui-flow.cjs');
const RecordList = require('../js/core/record-list-model');

for (const width of [390, 1280]) {
  test('general delivery button is released and reusable across OT records at ' + width, { timeout: 40000 }, async () => {
    const fixture = await start({ accountsRollout: false, count: 1 });
    let browser;
    try {
      for (const key of ['first', 'second']) {
        const order = {
          id: key, fecha: '2026-12-04', estado: 'en_progreso',
          cliente: 'Consumidor Final ficticio', tecnico: 'Técnico ficticio',
          ventaFbKey: 'fixture0', materiales: [{ cod: 'P', desc: 'Producto ficticio', vendida: 3, entregada: 0, instalada: 0 }]
        };
        apply(fixture.backend.state, RecordList.plan('sisventas/ordenes_trabajo/' + key, null, order, 'seed_' + key));
      }
      apply(fixture.backend.state, { sv_record_list_config: { schema: 1, ready: true } });
      browser = await chromium.launch({
        headless: true, executablePath: process.env.SV_TEST_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      });
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      const origin = new URL(fixture.url).origin;
      await context.route('**/*', route => {
        const request = route.request();
        if (new URL(request.url()).origin !== origin || !['GET', 'HEAD'].includes(request.method())) return route.abort();
        return route.continue();
      });
      const page = await context.newPage();
      await page.goto(fixture.url, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__moduleAudit?.notes);
      await page.evaluate(() => {
        __moduleAuditSourceControl.release('productos');
        __moduleAuditSourceControl.release('empleados');
        window.fixtureDeliveries = [];
        window.SVOTLifecycle = {
          prepare: async () => ({ atomicStock: true }),
          save: async (order, { entregas }) => {
            const { cantidad } = entregas[0];
            fixtureDeliveries.push([order.fbKey, cantidad]);
            return { ot: {
              ...order, custodiaIniciada: true, materiales: order.materiales.map(row => ({
                ...row, custodiaActiva: true, entregada: cantidad
              }))
            } };
          }
        };
      });
      await page.waitForFunction(() => document.querySelector('#ventas-tbody tr[data-indexed-sale]'));
      await page.evaluate(() => { showPage('ordentrabajo'); svCargarDatosDePaginaActual('ordentrabajo'); });
      await page.waitForFunction(() => otData.some(order => order.fbKey === 'second'));
      const delivery = page.locator('#ot-btn-entregar-materiales');
      for (const key of ['first', 'second']) {
        await page.evaluate(id => verOT(id), key);
        await page.locator('#ot-wiz301-nav').getByRole('button', { name: /Materiales/ }).click();
        assert.equal(await delivery.isDisabled(), false);
        await delivery.click();
        const picker = page.locator('dialog.sv-ot-delivery-selection');
        await picker.getByRole('textbox', { name: /Cantidad de Producto ficticio/ }).fill('2');
        await picker.getByRole('button', { name: 'Confirmar entrega' }).click();
        await page.waitForFunction(expected => fixtureDeliveries.at(-1)?.[0] === expected &&
          !document.querySelector('#ot-btn-entregar-materiales').hasAttribute('aria-busy'), key);
        assert.equal(await delivery.isDisabled(), false);
        assert.match(await delivery.innerText(), /Entregar materiales pendientes/);
      }
      assert.deepEqual(await page.evaluate(() => fixtureDeliveries), [['first', 2], ['second', 2]]);
      assert.equal(fixture.backend.commands.length, 0);
    } finally {
      await browser?.close();
      await new Promise(resolve => { fixture.server.close(resolve); fixture.server.closeAllConnections(); });
    }
  });
}
