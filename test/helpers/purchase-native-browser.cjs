'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createRequire } = require('node:module');

async function purchaseNativeBrowser({
  native, width = 390, sourceRoot = path.resolve(__dirname, '../..'), issuer,
  projector, launchBrowser = true, holdProject = launchBrowser, orderKey = 'order',
  uid = 'fixture_admin', role = 'admin', permissionConfig = null, permissionRevision = 1, preview = false, masters = {}, pdfExample = null, demoAssetRoot = null,
  firebasePackage = process.env.SV_FIREBASE_TEST_PACKAGE ||
    'C:/SisVentas/tmp/firebase-security-tools/package.json'
}) {
  const endpoint = new URL(native.base);
  assert.equal(endpoint.protocol, 'http:');
  assert.equal(endpoint.hostname, '127.0.0.1');
  assert.ok(endpoint.port && /^[-a-z0-9]+$/i.test(native.ns));
  assert.equal(typeof issuer?.process, 'function');
  assert.equal(typeof projector?.process, 'function');
  const load = createRequire(firebasePackage);
  const App = load('firebase/app');
  const DB = load('firebase/database');
  const assets = new Map([
    ['/sdk-app.js', path.resolve(path.dirname(firebasePackage), 'node_modules/firebase/firebase-app-compat.js')],
    ['/sdk-db.js', path.resolve(path.dirname(firebasePackage), 'node_modules/firebase/firebase-database-compat.js')],
    ...['css/app.css', 'css/surface-scroll.css', 'js/core/operational-read-model.js',
      'js/core/purchase-action-policy.v1.js','js/core/purchase-source-snapshot.v1.js', 'js/core/purchase-approved-wire.v1.js',
      'js/core/purchase-approved-writes.js', 'js/core/purchase-commercial.js',
      'js/modules/purchase-orders.js'].map(file => ['/' + file, path.resolve(sourceRoot, file)])
  ]);
  if (preview && demoAssetRoot) {
    assets.set('/vendor/tabler-icons.min.css', path.resolve(demoAssetRoot, 'tabler-icons.min.css'));
    assets.set('/vendor/fonts/tabler-icons.woff2', path.resolve(demoAssetRoot, 'fonts/tabler-icons.woff2'));
  }
  const canonical = preview ? require('./purchase-preview-canonical.cjs')(sourceRoot) : null;
  if (canonical) for (const file of [...previewFiles, ...canonical.scripts]) assets.set('/' + file, path.resolve(sourceRoot, file));
  if (preview) for (const file of ['js/core/purchase-simulator-dto.v1.js', 'js/core/purchase-exterior-close-money.v1.js',
    'js/core/purchase-exterior-close-plan.v1.js', 'js/core/purchase-exterior-direct-wire.v1.js',
    'js/core/purchase-exterior-direct.js']) assets.set('/' + file, path.resolve(sourceRoot, file));
  for (const file of assets.values()) fs.accessSync(file, fs.constants.R_OK);
  const config = { projectId: native.ns, databaseURL: 'https://' + native.ns + '.firebaseio.com' };
  const bootstrap = { config, host: endpoint.hostname, port: Number(endpoint.port), uid, role, permissionConfig, permissionRevision, preview, masters };
  const safeJson = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const pdfExampleScript = pdfExample ? '<script>(' + require('./purchase-preview-pdf-example.cjs').install.toString() + ')(' + safeJson(pdfExample) + ');</script>' : '';
  const scripts = [...assets.keys()].filter(url => url.startsWith('/sdk-') || url.startsWith('/js/core/'));
  const navigation = preview ? '<nav style="padding:12px"><button class="btn" data-preview-page="ordenes">Órdenes</button> <button class="btn" data-preview-page="balancecompra">Balance de compra</button> <button class="btn" data-preview-page="ventas-preview">Ventas ficticias</button></nav>' : '';
  const pages = preview ? purchasePages(sourceRoot) : '<div id="page-ordenes" class="page active" style="display:block;padding:16px"></div>';
  const iconCSS = preview && demoAssetRoot ? '<link rel="stylesheet" href="/vendor/tabler-icons.min.css">' : '';
  const html = '<!doctype html><html lang="es" class="dark-mode"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Compras · Pruebas locales</title><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/surface-scroll.css">' + iconCSS + '</head><body class="dark-mode"><header style="padding:12px 16px">Pruebas locales · Datos ficticios</header>' + navigation + '<button id="origin" class="btn">Abrir orden ficticia</button>' + pages + '<div id="notice" role="status" aria-live="polite"></div>' +
    scripts.map(url => '<script src="' + url + '"></script>').join('') +
    (canonical ? '<script src="/preview-canonical.js"></script>' : '') +
    '<script>(' + installBrowserFixture.toString() + ')(' + safeJson(bootstrap) + ');</script>' +
    pdfExampleScript +
    (preview ? previewFiles.filter(file => file.startsWith('js/modules/')).map(file => '<script src="/' + file + '"></script>').join('') : '') +
    '<script src="/js/modules/purchase-orders.js"></script>' +
    '<script>document.querySelector("#origin").addEventListener("click", () => ocAbrirOrden(' + safeJson(orderKey) + '));' + (preview ? '(' + startPreview.toString() + ')();' : '') + '</script></body></html>';
  const server = http.createServer((req, res) => {
    if (pdfExample) res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' " + endpoint.origin + ' ws://' + endpoint.host + "; img-src 'self' data: blob:; font-src 'self' data:; object-src blob:; frame-src blob:; base-uri 'none'");
    if (req.url === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(html);
    }
    if (canonical && req.url === '/preview-canonical.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      return res.end(canonical.code);
    }
    const file = assets.get(req.url);
    if (!file) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : file.endsWith('.woff2') ? 'font/woff2' : 'application/javascript');
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  const app = App.initializeApp(config, 'purchase-browser-worker-' + crypto.randomUUID());
  const db = DB.getDatabase(app);
  DB.connectDatabaseEmulator(db, endpoint.hostname, Number(endpoint.port), { mockUserToken: 'owner' });
  const stops = [], errors = [], held = [], commits = [];
  let queue = Promise.resolve(), browser, closed = false;
  let signalCommit;
  const nextCommit = new Promise(resolve => { signalCommit = resolve; });
  function enqueue(task) {
    const next = queue.then(() => closed ? undefined : task());
    queue = next.catch(error => { errors.push(error); });
    return next;
  }
  async function close() {
    closed = true;
    for (const stop of stops) stop();
    try {
      await browser?.close();
      await queue;
    } finally {
      DB.goOffline(db);
      await App.deleteApp(app);
      if (server.listening) await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections?.();
      });
    }
  }
  try {
    const onError = error => errors.push(error);
    stops.push(DB.onChildAdded(DB.ref(db, 'sv_purchase_requests'), snap => {
      enqueue(() => issuer.process(snap.key));
    }, onError));
    stops.push(DB.onChildAdded(DB.ref(db, 'sv_purchase_changes'), snap => {
      const intent = snap.val();
      if (!preview && !['commercial-commit','exterior-close'].includes(intent?.kind)) return;
      if (preview && ![1, 3, 4].includes(intent?.schema)) return;
      enqueue(async () => {
        commits.push(snap.key);
        if (holdProject) held.push(snap.key);
        else await projector.process(snap.key);
        signalCommit(snap.key);
      });
    }, onError));
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    if (!launchBrowser) return { url: origin, errors, commits, nextCommit, close };
    const { chromium } = require('playwright');
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.SV_PURCHASE_BROWSER_CHROME ||
        'C:/Program Files/Google/Chrome/Application/chrome.exe'
    });
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', onError);
    const unexpectedHttp = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin || url.origin === endpoint.origin) return route.continue();
      unexpectedHttp.push(route.request().method() + ' ' + url.protocol + '//' + url.host + url.pathname);
      return route.abort();
    });
    await page.goto(origin);
    return {
      url: origin, page, errors, commits, unexpectedHttp, nextCommit, close,
      project: () => enqueue(async () => {
        assert.equal(held.length, 1, 'La proyección debe corresponder a un único commit retenido');
        const result = await projector.process(held[0]);
        held.shift();
        return result;
      })
    };
  } catch (error) {
    await close();
    throw error;
  }
}

function installBrowserFixture({ config, host, port, uid, role, permissionConfig, permissionRevision, preview, masters }) {
      const app = firebase.initializeApp(config);
      const db = app.database();
      db.useEmulator(host, port, { mockUserToken: { sub: uid, user_id: uid } });
      const sdk = {
        ref: (database, key) => key === undefined || key === '' ? database.ref() : database.ref(key),
        get: ref => { window.sdkReadMetrics.gets++; return ref.get(); },
        update: async (ref, patch) => {try{return await ref.update(patch);}catch(error){window.sdkFailures.push({code:error.code,message:error.message});throw error;}},
        set: (ref, value) => ref.set(value),
        remove: ref => ref.remove(),
        push: (ref, value) => ref.push(value),
        runTransaction: async (ref, mutate, options) => ref.transaction(mutate, undefined, options?.applyLocally),
        query: (ref,...constraints) => constraints.reduce((next,apply)=>apply(next),ref),
        orderByChild: field => ref => ref.orderByChild(field), equalTo: value => ref => ref.equalTo(value),
        limitToFirst: count => ref => ref.limitToFirst(count),
        onValue(ref, callback, error) {
          window.sdkReadMetrics.listeners++;const wrapped=value=>{window.sdkReadMetrics.events++;callback(value);};ref.on('value', wrapped, error);
          return () => ref.off('value', wrapped);
        }
      };
      window.notes = [];window.sdkFailures=[];window.sdkReadMetrics={gets:0,listeners:0,events:0};
      window.httpWrites = 0;
      document.addEventListener('sisventas:session-ended', () => db.goOffline());
      Object.assign(window, {
        fixtureSdk: sdk, fbDB: db, fbRef: sdk.ref, fbGet: sdk.get, fbOnValue: sdk.onValue,
        fbAuth: { currentUser: { uid, getIdTokenResult: async () => ({ claims: {} }) } },
        isAuthenticated: true, currentUserUid: uid, currentRole: role, currentUser: 'Usuario ficticio',
        PERMISOS_ROLES: { [role]: permissionConfig || { indiceRevision: permissionRevision, indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true} } },
        permisoModulo: () => true, tienePermiso: () => true, svConfirm: preview ? window.svConfirm : async () => true,
        notify(message) { notes.push(message); document.querySelector('#notice').textContent = message; },
        proveedoresData: masters.providers ?? [{ fbKey: 'provider', nombre: 'Proveedor ficticio', activo: true }],
        prodData: Array.isArray(masters.products) ? masters.products : Object.fromEntries(Object.entries(masters.products ?? {}).map(([fbKey, product]) => [fbKey, {...product, fbKey}])), ventasList: masters.sales ?? [],
        TIPO_CAMBIO_CONFIG: masters.exchangeRates ?? {},
        fetch(url,options={}) { if(preview&&String(url)==='https://criptoya.com/api/usdt/ars/1'&&(!options.method||options.method==='GET')){window.marketReads=(window.marketReads||0)+1;return Promise.reject(Error('En la prueba local se usa cotización manual.'));}window.httpWrites++;return Promise.reject(Error('HTTP de aplicación inesperado')); }
      });
      SVPurchaseCommercial.install(sdk);
      if (preview) SVPurchaseExteriorDirect.install(sdk);
      if (preview) SVOperationalWrites.install({ sdk });
}

const previewFiles = [
  'js/core/commercial-money.v1.js','js/core/operational-writes.js', 'js/core/guarded-writes.js',
  'js/core/purchase-receipt-costs.v1.js', 'js/core/stock-purchase-costs.v1.js',
  'js/core/purchase-order-links.v1.js', 'js/core/purchase-order-export.v1.js',
  'js/modules/purchase-order-search.v1.js', 'js/modules/exterior-preparation.js', 'js/modules/purchase-pdf-import.js'
];

function purchasePages(sourceRoot) {
  const index = fs.readFileSync(path.resolve(sourceRoot, 'index.html'), 'utf8');
  const start = index.indexOf('<div id="page-ordenes"');
  const end = index.indexOf('<div id="page-facturas"', start);
  assert.ok(start >= 0 && end > start, 'Faltan las páginas de Compras en index.html');
  const markup = index.slice(start, end).trim().replace(/<!--[^]*?-->/g, '');
  assert.ok(!/<script\b/i.test(markup), 'La página de órdenes debe contener sólo markup');
  return '<div id="page-balancecompra" class="page"><div id="balance-compra-content"></div></div>' +
    '<section id="page-ventas-preview" class="page"><div class="card"><h2>Ventas ficticias</h2><div id="preview-sales"></div></div></section>' + markup;
}

function startPreview() {
  const pages = ['ordenes', 'balancecompra', 'ventas-preview'];
  const sales = document.getElementById('preview-sales');
  for (const sale of Object.values(window.ventasList || {})) {
    if (!sale?.fbKey) continue;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:space-between;padding:8px 0';
    const title = document.createElement('span');
    title.textContent = [sale.id || sale.numero || sale.fbKey, sale.cliente].filter(Boolean).join(' · ');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-sm';
    button.textContent = 'Preparar / ver compra';
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await window.SisVentasCompras.createListFromSale(sale, { silent: false });
      } catch (error) {
        window.notify(error.message);
      } finally {
        button.disabled = false;
      }
    });
    row.append(title, button);
    sales.append(row);
  }
  if (!sales.childElementCount) sales.textContent = 'No hay ventas ficticias cargadas.';
  window.showPage = function (name) {
    if (!pages.includes(name)) {
      window.notify('Esta página queda fuera de la prueba de Compras.');
      return;
    }
    for (const key of pages) {
      const page = document.getElementById('page-' + key);
      page.classList.toggle('active', key === name);
      page.style.display = key === name ? 'block' : 'none';
    }
    if (name === 'balancecompra') window.renderBalanceCompra();
  };
  for (const button of document.querySelectorAll('[data-preview-page]')) {
    button.addEventListener('click', () => showPage(button.dataset.previewPage));
  }
  showPage('ordenes');
  new MutationObserver(()=>window.svSincronizarPilaModales()).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','open']});
  SisVentasCompras.start();
}

// Call from the native pipeline with a seeded order/sale/stock receipt fixture.
async function assertReceiptWaitsForProjection(f, native, { orderKey = 'order', providerKey = 'provider', timeoutMs = 25000 } = {}) {
  const { page } = f;
  await page.locator('#origin').focus();
  await page.evaluate(key => ocAbrirOrden(key), orderKey);
  const modal = page.locator('#oc-order-modal');
  await modal.waitFor({ state: 'visible' });
  await modal.locator('.oc-item-provider').selectOption(providerKey);
  await modal.locator('.oc-real-cost').fill('12');
  await modal.locator('.oc-receive-now').fill('2');
  await modal.locator('[onclick="ocRegistrarRecepcion()"]').click();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('El SDK no confirmó el commit de recepción: ' + f.errors.join(', '))), timeoutMs);
  });
  const id = await Promise.race([f.nextCommit, timeout]).finally(() => clearTimeout(timer));
  assert.equal((await native.get('sv_purchase_receipts/' + id)).committed, true);
  assert.equal(await native.get('sv_purchase_pending/' + id), true);
  assert.equal(await modal.isVisible(), true);
  assert.equal(await page.evaluate(() => notes.some(note => note.startsWith('Recepción registrada'))), false);
  await f.project();
  await page.waitForFunction(() => notes.some(note => note.startsWith('Recepción registrada')));
  await modal.waitFor({ state: 'hidden' });
  assert.equal(await native.get('sv_purchase_pending/' + id), null);
  assert.deepEqual(f.commits, [id]);
  assert.equal(await page.evaluate(() => httpWrites), 0);
  assert.deepEqual(f.unexpectedHttp, []);
  assert.deepEqual(f.errors, []);
  return id;
}

module.exports = { purchaseNativeBrowser, assertReceiptWaitsForProjection };
