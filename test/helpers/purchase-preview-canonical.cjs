'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const entryPoints = [
  '_rentIngresoNetoVenta', '_rentCostoVenta', 'obtenerCostoItemVenta',
  'obtenerDolarReferenciaProducto', 'origenProveedorProducto',
  'svConfirm','svPrompt','svAlert','svCapturarContextoOperacion'
];

function purchasePreviewCanonical(sourceRoot) {
  const index = fs.readFileSync(path.join(sourceRoot, 'index.html'), 'utf8');
  const scripts = [...index.matchAll(/<script\b[^>]*\bsrc=["'](?:\.\/)?(js\/app\.v[\d.]+\.js)(?:\?[^"']*)?["']/gi)];
  if (scripts.length !== 1) throw Error('Se esperaba un único bundle activo en index.html');
  const activeApp = scripts[0][1];
  const app = fs.readFileSync(path.join(sourceRoot, activeApp), 'utf8');
  const declarations = new Map();
  // Bundle convention: global named declarations start in column zero.
  for (const match of app.matchAll(/^function ([\w$]+)\([^\r\n]*\)\s*\{[\s\S]*?^\}/gm)) {
    const [, name] = match;
    if (!declarations.has(name)) declarations.set(name, []);
    declarations.get(name).push(match[0]);
  }
  const selected = new Map();
  function include(name) {
    if (selected.has(name)) return;
    const matches = declarations.get(name);
    if (matches?.length !== 1) throw Error('Declaración canónica ausente o ambigua: ' + name);
    const body = matches[0];
    selected.set(name, body);
    // Include global helpers referenced by the declaration, including typeof guards.
    for (const token of body.matchAll(/\b[A-Za-z_$][\w$]*\b/g)) {
      const dependency = token[0];
      if (declarations.has(dependency) &&
          (body.slice(token.index + dependency.length).match(/^\s*\(/) ||
           /typeof\s+$/.test(body.slice(Math.max(0, token.index - 12), token.index)))) include(dependency);
    }
  }
  for (const name of entryPoints) include(name);
  const priceCorrections = app.match(/^var _PRECIOS_CONTAMINADOS_CONFIRMADOS_\d+ = \{[\s\S]*?^\};/m);
  if (!priceCorrections) throw Error('Falta el catálogo canónico de correcciones históricas');
  const dialogGlobals=['_svDialogoCola','_svModalSyncPendiente'].map(name=>{const match=app.match(new RegExp('^var '+name+' = [^\\r\\n]+;','m'));if(!match)throw Error('Falta estado canónico de diálogo: '+name);return match[0];});
  const code = [...dialogGlobals,priceCorrections[0], ...selected.values()].join('\n\n');
  new vm.Script(code, { filename: activeApp + '#purchase-preview' });
  return {
    activeApp, code, functions: [...selected.keys()],
    scripts: ['js/core/commercial-money.v1.js','js/core/sale-costs.v1.js'],
    globals: ['prodData', 'proveedoresData', 'TIPO_CAMBIO_CONFIG', '_tipoCambioActual']
  };
}

module.exports = purchasePreviewCanonical;

if (require.main === module) {
  const assert = require('node:assert/strict');
  const sourceRoot = process.argv[2];
  if (!sourceRoot) throw Error('Indicá sourceRoot como primer argumento');
  const canonical = purchasePreviewCanonical(sourceRoot);
  const context = vm.createContext({
    URL, prodData: { fixture: { codigo: 'P1', compraARS: 300 } },
    proveedoresData: [{ fbKey: 'py', nombre: 'Proveedor ficticio', pais: 'Paraguay' }],
    TIPO_CAMBIO_CONFIG: { oficial: 1000 }
  });
  context.window = context;
  for (const file of canonical.scripts) vm.runInContext(fs.readFileSync(path.join(sourceRoot, file), 'utf8'), context);
  vm.runInContext(canonical.code, context);
  assert.equal(context._rentIngresoNetoVenta({ total: 121, iva: 21 }), 100);
  assert.equal(context._rentCostoVenta({ items: [{ cod: 'P1', qty: 2 }], costoTotal: 1 }), 600);
  assert.equal(context.obtenerCostoItemVenta({ qty: 2, costoUnitarioUSD: 3 }), 6000);
  assert.equal(context.obtenerDolarReferenciaProducto().valor, 1000);
  assert.equal(context.origenProveedorProducto({ proveedorKey: 'py' }).exterior, true);
  console.log(canonical.activeApp, canonical.functions.length + ' declaraciones; fixture OK');
}
