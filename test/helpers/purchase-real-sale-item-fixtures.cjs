'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { randomUUID } = require('node:crypto');

function createFixtures(sourceRoot) {
  const fromRoot = file => path.resolve(sourceRoot, file);
  const product = {
    fbKey: 'fixture_product', codigo: 'P100', compraARS: 25,
    garantiaConfig: { estado: 'si', meses: 12, inicio: 'entrega', equipo: false, serie: true }
  };
  const root = { prodData: { [product.fbKey]: product }, ventasList: [], crypto: { randomUUID } };
  root.window = root;
  const ctx = vm.createContext(root);
  vm.runInContext(fs.readFileSync(fromRoot('js/modules/garantia-circuito.js'), 'utf8'), ctx);
  const index = fs.readFileSync(fromRoot('index.html'), 'utf8');
  const active = index.match(/<script\b[^>]*src=["'](?:\.\/)?(js\/app\.v[\d.]+\.js)(?:\?[^"']*)?["']/i)?.[1];
  if (!active) throw Error('No se encontró el bundle activo');
  const app = fs.readFileSync(fromRoot(active), 'utf8');
  const correction = app.match(/^function otItemsCorreccionCerrada\([^\r\n]*\)\s*\{[\s\S]*?^\}/m);
  if (!correction) throw Error('No se encontró el helper de corrección OT');
  vm.runInContext(correction[0], ctx);
  root.obtenerProductoPorCodigoVenta = key => key === product.codigo ? product : null;
  root.SVSaleCosts = require(fromRoot('js/core/sale-costs.v1.js')).create(root);
  root.SVStockPurchaseCosts = require(fromRoot('js/core/stock-purchase-costs.v1.js'));
  const writer = require(fromRoot('js/core/sale-writer.v1.js')).create(root);
  const row = { cod: product.codigo, productoFbKey: product.fbKey, desc: 'Material ficticio', qty: 2, punit: 70, costoUnitarioCompra: 25 };
  const record = { items: [row], conIva: false };
  const local = writer.prepare(record).items[0];
  const stock = writer.prepare(record, null, {
    loaded: { inventario_operativo: true },
    inventory: { [product.fbKey]: { general: 1, costoReferenciaStock: { order: 'order_fixture', number: 'OC-1', stamp: 123456, unit: 20 } } }
  }).items[0];
  const ot = { fbKey: 'ot_fixture' };
  const materials = [{ ...row, productoKey: product.fbKey, sub: 140,
    correccionMaterialOTKey: ot.fbKey, correccionMaterialId: 'mfix_' + 'a'.repeat(32) }];
  const original = { items: [local], conIva: false };
  const correctedItems = root.otItemsCorreccionCerrada(original, ot, materials);
  correctedItems[1].costoUnitarioCompra = 25;
  const correctionWriter = require(fromRoot('js/core/sale-writer.v1.js')).create({
    ...root, SVCommercialDocument: { preserve: next => next }
  });
  const corrected = correctionWriter.prepare({ ...original, items: correctedItems }, original, null,
    { preserveOriginalItems: true }).items[1];
  return JSON.parse(JSON.stringify({ local, stock, corrected }));
}

function missingFields(value, fields, prefix = '') {
  const missing = [];
  for (const [key, child] of Object.entries(value)) {
    const name = prefix + key;
    const field = fields[key];
    if (!field) missing.push(name);
    else if (field.type === 'object' && child && typeof child === 'object') {
      missing.push(...missingFields(child, field.fields, name + '.'));
    }
  }
  return missing;
}

module.exports = { createFixtures, missingFields };

if (require.main === module) {
  const [sourceRoot, shapeFile] = process.argv.slice(2);
  const { snapshot } = require(path.resolve(shapeFile));
  for (const [name, item] of Object.entries(createFixtures(sourceRoot))) {
    console.log(name + ': ' + (missingFields(item, snapshot).join(', ') || 'sin campos ausentes'));
  }
}
