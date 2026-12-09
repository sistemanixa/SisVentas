'use strict';
const M = require('./product-picker-search-model');

const MASTER = 'sisventas/productos';
const PUBLIC_CATALOG = 'sv_catalogo_publico';
const lanes = new Map([
  ['internal', { root: M.ROOT, source: MASTER, normalization: 'v16-all-substring-stopwords-ngram3' }],
  ['public', { root: 'sv_product_picker_public_search/v1', source: PUBLIC_CATALOG, normalization: 'v16-distributor-public-substring-stopwords-ngram3' }]
]);
function lane(id = 'internal') {
  const value = lanes.get(id);
  if (!value) throw new TypeError('El índice solicitado no existe.');
  return { id, ...value, modelHash: M.digest({ schema: 1, fields: M.FIELDS, normalization: value.normalization }) };
}

function publicOffer(master, entry) {
  // Same admission as distributor-documents.projectProduct. The numerical price
  // is used only to determine eligibility and never enters the search row.
  return M.plain(master) && M.plain(entry) && master.categoria === 'COMPRAS PARAGUAY' &&
    master.activo !== false && !['Inactivo','inactivo'].includes(master.estado) && !master.esManoDeObra &&
    master.catalogoVisible !== false && Number.isFinite(entry.precioUSD) && entry.precioUSD > 0 && entry.precioUSD <= 1e9;
}

const publishedCode = master => String(master.codigo || '').slice(0, 60);

function publicRow(key, { master, entry }) {
  if (!publicOffer(master, entry)) return null;
  const code = publishedCode(master) || key;
  const name = String(entry.nombre || 'Producto').slice(0, 250);
  const brand = String(entry.marca || '').slice(0, 160);
  const description = String(entry.descripcion || '').slice(0, 500);
  const category = 'COMPRAS PARAGUAY';
  const normalizedBrand = M.normalize(brand), normalizedCategory = M.normalize(category);
  const fields = {
    principales: M.normalize([code, name, brand].join(' ')),
    todo: M.normalize([code, name, description, brand, category].join(' ')),
    nombre: M.normalize(name), marca: normalizedBrand, codigo: M.normalize(code),
    descripcion: M.normalize(description), proveedor: '', categoria: normalizedCategory
  };
  const unit = 'Unidad';
  return { schema: 1, productKey: key, code, name, unit, active: true, labor: false, category,
    brand: brand.trim().toUpperCase(), fields, sourceHash: M.digest({ code, name, unit, brand, description, category }),
    survey: { central: false, comunicador: false, grabador: false } };
}

module.exports = { lane, MASTER, PUBLIC_CATALOG, publicRow, publicOffer, publishedCode };
