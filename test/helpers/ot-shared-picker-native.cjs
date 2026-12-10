'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const modules = [
  ['SVCommercialMoney', 'js/core/commercial-money.v1.js'],
  ['SVProductPicker', 'js/core/product-picker.js'],
  ['SVProductPickerRemote', 'js/core/product-picker-remote.js'],
  ['SVProductPickerBindings', 'js/core/product-picker-bindings.js'],
  ['SVProductPickerHost', 'js/modules/product-picker-host.js'],
  ['SVProductPickerRuntime', 'js/modules/product-picker-runtime.js']
];

function installRoutes(server, sourceRoot, { consumer, products, reference }) {
  const requests = [];
  const listeners = server.listeners('request');
  server.removeAllListeners('request');
  const assets = new Map(modules.map(([, filename]) => ['/fixture-ot-picker/' + filename, filename]));
  assets.set('/fixture-ot-picker/style.css', 'css/catalog-product-picker.css');
  const paths = ['buscar', 'verificar', 'referencia-ot'];
  server.on('request', async (req, res) => {
    const pathname = new URL(req.url, 'http://fixture.invalid').pathname;
    if (assets.has(pathname) && req.method === 'GET') {
      res.setHeader('Content-Type', pathname.endsWith('.css') ? 'text/css' : 'text/javascript');
      return res.end(fs.readFileSync(path.join(sourceRoot, assets.get(pathname))));
    }
    const route = paths.find(name => pathname === '/productos/selector/' + name);
    if (!route) { for (const listener of listeners) listener.call(server, req, res); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    try {
      assert.equal(req.method, 'POST');
      assert.equal(req.headers.authorization, 'Bearer ot-picker-fixture-token');
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (Buffer.byteLength(body) > 4096) throw Error('Excess fixture input');
      }
      const command = JSON.parse(body);
      requests.push({ route, command });
      if (route === 'referencia-ot') {
        assert.equal(typeof reference, 'function');
        return res.end(JSON.stringify(await reference(command)));
      }
      assert.equal(command.consumer, consumer);
      assert.equal(command.context.currency, 'ARS');
      assert.equal(command.context.documentId, command.context.otKey);
      if (consumer === 'ot-correccion') assert.equal(command.context.rowIndex, 0);
      const available = await products();
      if (route === 'buscar') {
        const query = command.query.trim().toUpperCase();
        assert.ok(Number.isInteger(command.limit) && command.limit > 0 && command.limit <= 25);
        const items = available.filter(product => (product.code.toUpperCase().startsWith(query) || product.name.toUpperCase().startsWith(query)))
          .slice(0, command.limit).map(product => ({
            productKey: product.key, code: product.code, name: product.name, unit: 'Unidad',
            indicativeQuote: { amount: product.amount, currency: 'ARS', basis: 'unit-sale' }
          }));
        return res.end(JSON.stringify({ ok: true, items }));
      }
      const product = available.find(entry => entry.key === command.productKey);
      assert.ok(product, 'verify reads the exact selected remote identity');
      return res.end(JSON.stringify({ ok: true, selection: { productKey: product.key }, code: product.code,
        name: product.name, unit: 'Unidad', quote: { amount: product.amount, currency: 'ARS', basis: 'unit-sale' }, checkedAt: Date.now() }));
    } catch (error) {
      return res.writeHead(error.statusCode || 500).end(JSON.stringify({ ok: false, mensaje: error.message }));
    }
  });
  return requests;
}

async function bindPicker(page) {
  // Standalone correction fixture loads the same verification/review functions as the active app.
  if(!await page.evaluate(()=>typeof window.verificarSeleccionProductoClasico==='function')){
    const {functionSource}=require('./app-functions.cjs');
    await page.addScriptTag({content:'var _svManualClassicContext=null;var _svLegacyReviewOpen=false;var _svDialogoCola=Promise.resolve();var _svModalSyncPendiente=false;'+['_svModalEsVisible','svSincronizarPilaModales','_svCrearDialogoSistema','svDialogoSistema','svConfirm','_svRunClassicVerification','verificarSeleccionProductoClasico'].map(functionSource).join('\n')});
  }

  for (const [globalName, filename] of modules) {
    if (!await page.evaluate(name => !!window[name], globalName)) await page.addScriptTag({ url: new URL('/fixture-ot-picker/' + filename, page.url()).href });
  }
  await page.evaluate(() => {
    const headers = async initial => ({ ...initial, Authorization: 'Bearer ot-picker-fixture-token' });
    const source = SVProductPickerRemote.create({ baseUrl: location.origin, projectContext: SVProductPickerRuntime.projectContext, headers });
    window.SVProductSelector = SVProductPickerRuntime.create({ root: window, baseUrl: location.origin, source });
  });
}

async function pick(page, opener, title, code, {continuous = false, query = code} = {}) {
  await opener.click();
  const picker = page.getByRole('dialog', { name: title, exact: true });
  await picker.getByRole('searchbox').fill(query);
  const selectedDialog = continuous ? await picker.elementHandle() : null;
  await picker.getByRole('button', { name: new RegExp('^' + code.replace(/[^a-z0-9]/gi, '\\$&') + '\\b') }).first().click();
  if (selectedDialog) await page.waitForFunction(element => !element.isConnected, selectedDialog);
  return picker;
}

async function pickAdditional(page, code) {
 const modal=page.locator('#ot-selector-prod-modal'),input=modal.locator('#ot-sel-prod-buscar');
 await input.click();await input.fill(code);
 await modal.locator('#ot-sel-prod-lista [onclick^="otAgregarAlCarrito("]').filter({hasText:code}).first().click();
 await page.locator('#ot-sel-prod-carrito input').waitFor({state:'attached'});
 await page.waitForFunction(()=>document.querySelector('#ot-sel-prod-buscar').value===''&&!document.querySelector('#ot-selector-prod-modal')._svVerifyingProduct);
}

async function pickCorrection(page, code, {query=code}={}) {
 const dialog=page.locator('dialog.sv-ot-original-product-correction');
 const search=dialog.getByRole('searchbox',{name:'Buscar producto correcto',exact:true});
 await search.click();await search.fill(query);
 await dialog.locator('[aria-label="Productos del catálogo"]').getByRole('button').filter({hasText:code+' ·'}).click();
 const review=page.locator('.sv-system-dialog-overlay');await review.waitFor({state:'visible'});
 await review.getByRole('button',{name:'Aceptar valor verificado',exact:true}).click();
 await review.waitFor({state:'detached'});
 await page.waitForFunction(code=>Array.from(document.querySelectorAll('dialog p')).some(p=>p.textContent.startsWith('Seleccionado: '+code+' ·')),code);
 return dialog;
}
module.exports = { installRoutes, bindPicker, pick, pickAdditional, pickCorrection };
