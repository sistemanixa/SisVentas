'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');

const root = path.resolve(process.env.SV_RELEASE_ROOT || process.cwd());
const releaseRequire = createRequire(path.join(root, 'index.html'));
const oldRef = process.env.SV_PREVIOUS_REF || 'dd5022b4';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const old = file => execFileSync('git', ['show', oldRef + ':' + file], { cwd: root, encoding: 'utf8' });
const html = read('index.html');
const panel = source => {
  const start = source.indexOf('<div id="user-panel"');
  const end = source.indexOf('<!-- MODAL NUEVO COMUNICADO INTERNO -->', start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
};
const screenshots = process.env.SV_RELEASE_QA_OUT
  ? path.resolve(process.env.SV_RELEASE_QA_OUT)
  : path.join(__dirname, 'corte-v3238-qa-capturas');

async function capture(page, name) {
  fs.mkdirSync(screenshots, { recursive: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.screenshot({ path: path.join(screenshots, name + '-' + width + '.png'), animations: 'disabled' });
  }
}

async function browserPage(t) {
  const { chromium } = releaseRequire('playwright');
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_BIN && { executablePath: process.env.CHROME_BIN })
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route('**/*', route => route.abort());
  return page;
}

test('Administrativo autorizado abre Cuenta corriente sin los indicadores del administrador', async t => {
  const page = await browserPage(t);
  const start = html.indexOf('<div id="cc-admin-metrics"');
  const end = html.indexOf('<div class="card">', start);
  assert.ok(start >= 0 && end > start);
  await page.setContent('<html class="sv-v3-preview dark-mode"><body class="dark-mode"><main style="padding:16px"><h1>Cuenta corriente</h1><section id="page-cuentacorriente">' + html.slice(start, end) +
    '<table id="cc-tbl"><tbody id="cc-tbody"><tr><td>Cuenta ficticia</td></tr></tbody></table></section></main></body></html>');
  await page.addStyleTag({ content: read('css/app.css') });
  await page.evaluate(() => {
    window.currentRole = 'administrativo';
    window.permisoModulo = name => name === 'cuentacorriente';
    window._svPaginaDesdeRuta = () => 'cuentacorriente';
    window.SVClientAccountMode = {};
    window.SVClientAccountWriterProof = {};
  });
  await page.addScriptTag({ content: read('js/modules/client-account-host.v1.js') });
  await page.evaluate(() => window.SVClientAccountHost.ensure());
  assert.equal(await page.locator('#cc-admin-metrics').isVisible(), false);
  assert.equal(await page.locator('#cc-tbl').isVisible(), true);
  await capture(page, 'cuenta-corriente-administrativo');
  await page.evaluate(async () => {
    window.currentRole = 'admin';
    document.dispatchEvent(new Event('sisventas:role-changed'));
    await window.SVClientAccountHost.ensure();
  });
  assert.equal(await page.locator('#cc-admin-metrics').isVisible(), true);
  await capture(page, 'cuenta-corriente-admin');
  await page.evaluate(() => {
    window.currentRole = 'administrativo';
    document.dispatchEvent(new Event('sisventas:role-changed'));
  });
  assert.equal(await page.locator('#cc-admin-metrics').isVisible(), false);
});

test('Catálogo como primer módulo pide productos únicamente con permiso', () => {
  const { functionSource } = releaseRequire('./test/helpers/app-functions.cjs');
  const source = functionSource('svCargarDatosDePaginaActual');
  const contract = releaseRequire('./js/core/commercial-form-data.v1.js');
  for (const autorizado of [true, false]) {
    const calls = [];
    const context = {
      currentRole: 'administrativo',
      document: { querySelector: () => null },
      permisoModulo: module => autorizado && module === 'catalogo',
      SVCommercialFormData: contract
    };
    context.window = context;
    for (const match of source.matchAll(/\b(?:fbCargar\w+|cargarKits|cargarCargos|svCargarInicioDashboardDemandado|spCargar)\b/g)) {
      context[match[0]] = () => calls.push(match[0]);
    }
    vm.runInNewContext(source + '\nsvCargarDatosDePaginaActual("catalogo");', context);
    assert.deepEqual(calls, autorizado ? ['fbCargarProductos'] : []);
  }
});

test('el menú cambia de HTML7 y recursos7 a HTML8 y recursos8 sin handler huérfano', async t => {
  const page = await browserPage(t);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const script = 'js/modules/v3-visual-preview.js';
  const css = 'css/v3-preview.css';
  const previous = old('index.html');
  await page.setContent(panel(previous));
  await page.addStyleTag({ content: old(css) });
  await page.addScriptTag({ content: old(script) });
  const classic = page.getByRole('button', { name: 'Clásico', exact: true });
  await page.locator('#user-panel').evaluate(node => { node.style.display = 'block'; });
  await classic.click();
  assert.equal(await page.evaluate(() => typeof window.aplicarEstiloVisual), 'function');

  const sw = read('sw.js');
  const rootClass = html.match(/<html[^>]*\bclass="([^"]+)"/)?.[1];
  assert.match(rootClass, /\bsv-v3-preview\b/);
  for (const asset of [script, css]) {
    const query = html.split('./' + asset + '?v=')[1]?.split('"')[0];
    assert.ok(query);
    assert.ok(sw.includes('./' + asset + '?v=' + query));
  }
  await page.goto('about:blank');
  await page.setContent('<html class="' + rootClass + '">' + panel(html) + '</html>');
  await page.addStyleTag({ content: read(css) });
  await page.addScriptTag({ content: read(script) });
  assert.equal(await classic.count(), 0);
  assert.equal(await page.locator('[onclick*="aplicarEstiloVisual"]').count(), 0);
  assert.equal(await page.locator('#dark-mode-toggle').count(), 1);
  assert.equal(await page.evaluate(() => typeof window.aplicarEstiloVisual), 'undefined');
  assert.deepEqual(errors, []);
  await page.addStyleTag({ content: read('css/app.css') });
  await page.evaluate(() => {
    document.documentElement.classList.add('dark-mode');
    document.body.classList.add('dark-mode');
    document.getElementById('user-panel').style.display = 'block';
    document.getElementById('dark-mode-toggle').checked = true;
    document.getElementById('up-version').textContent = 'v3.23.8';
  });
  await capture(page, 'menu-estilo-unico');
});
