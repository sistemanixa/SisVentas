'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {files} = require('../scripts/deploy-secure-hosting.cjs');
const root = path.resolve(__dirname, '..');

// F4 y F8. Se admiten consumidores del puerto y comparaciones de identidad.
// La prueba de Configuración cubre por separado sus botones y la sincronización.
const privatePath = /(?:^|\/)(?:test|tests|__tests__|fixtures?|cotizador|cloud-functions|scripts)(?:\/|$)|(?:^|\/)(?:f4-(?:controller-port|ui-bridge|shared-journal|site-port|point)|f8-clients-chain|f2-chain|shared-rtdb-lab|qa-commercial-review|client-delete-coordinator-v4|client-restore-trial-v4)(?:[.-]|$)/i;
const markers = [
  ['datos de ensayo', /\b(?:v4-fictional|demoSites|demoMain|demoSecond|demoKeep|demoSitesManifestV2)\b/],
  ['escritor de ensayo', /\b(?:_local_f4|demoFrame|sharedJournal)\b|node:sqlite|(?:test\/helpers|cotizador)\/(?:f4-|f8-|shared-rtdb-lab|client-delete-coordinator-v4)/],
  ['instalación del puerto', /\bSVClientGroupPort\b(?:["']\s*\])?\s*(?:\?\?|\|\||&&)?=(?!=|>)|[,{]\s*["']?SVClientGroupPort["']?\s*:|\b(?:defineProperty|Reflect\.set)\s*\(\s*[^,]+,\s*["']SVClientGroupPort["']/],
  ['entrada de carga', /\b(?:fbSeedDatos|seedDemo)\b/i]
];

function inspect(name, text) {
  const reasons = privatePath.test(name) ? ['ruta privada'] : [];
  for (const [label, pattern] of markers) {
    if (pattern.test(text)) reasons.push(label);
  }
  return reasons;
}

test('Hosting V4 separa el laboratorio de bajas y sus escritores de todos los recursos ofrecidos', t => {
  const names = files();
  assert.ok(names.includes('index.html') && names.includes('sw.js'), 'Faltan entradas públicas');
  const violations = [];
  for (const name of names) {
    // Incluso mapas, recursos diferidos y archivos sin enlace desde el índice.
    // Leer bytes como texto conserva las marcas ASCII sin importar el activo.
    const reasons = inspect(name, fs.readFileSync(path.join(root, name), 'utf8'));
    if (reasons.length) violations.push({name, reasons});
  }
  t.diagnostic(names.length + ' recursos del manifiesto inspeccionados');
  assert.deepEqual(violations, []);
});

test('El control distingue instalaciones y copias renombradas de simples lectores', () => {
  for (const [name, source] of [
    ['js/fixtures/tree.js', ''],
    ['js/core/f4-shared-journal.min.js', ''],
    ['js/renamed.js.map', '{"sourcesContent":["_local_f4/journal/demoSites"]}'],
    ['sw.js', 'globalThis.SVClientGroupPort = provider'],
    ['index.html', 'window["SVClientGroupPort"] ??= provider'],
    ['js/host.js', "Object.defineProperty(view,'SVClientGroupPort',descriptor)"],
    ['js/bootstrap.js', 'Object.assign(view, {"SVClientGroupPort": provider})'],
    ['js/late.mjs', 'window.fbSeedDatos()'],
    ['js/other.js', 'init.demoFrame.frame.patch']
  ]) assert.ok(inspect(name, source).length, name);
  assert.deepEqual(inspect('js/core/v4/client-group-review.js',
    'const demo = window.SVClientGroupPort; if (view.SVClientGroupPort === demo) read();'), []);
});
