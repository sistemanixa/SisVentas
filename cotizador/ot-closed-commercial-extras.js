'use strict';

const Money = require('./commercial-models/commercial-money.v1.js');
const Payments = require('./payment-membership-index');
const { digest } = require('./labor-guard');
const { unit } = require('./sale-cost-correction');
const { closed } = require('./ot-lifecycle-model');

const otRoot = 'sisventas/ordenes_trabajo/';
const saleRoot = 'sisventas/ventas/';
const saleFields = ['items', 'subtotal', 'iva', 'total', 'descuento', 'audit'];
const zeroFields = ['entregada', 'instalada', 'cantidadInstalada', 'devueltaPendiente',
  'devuelta', 'enTecnico', 'danada', 'faltante', 'stockBaseInstalada'];
const falseFields = ['custodiaActiva', 'custodiaClasificada', 'stockPendiente'];
const materialFields = new Set(['correccionMaterialId', 'correccionMaterialOTKey',
  'adicionalOT', 'origen', 'destinoVenta', 'ventaDestinoFbKey', 'ventaDestinoId',
  'productoKey', 'cod', 'desc', 'qty', 'vendida', 'cantidad', 'punit', 'sub', 'disc',
  'agregadoEn', 'agregadoPor', 'esManoDeObra', ...zeroFields, ...falseFields]);
const materialText = ['desc', 'agregadoEn', 'agregadoPor'];
const costSnapshotFields = ['costoUnitarioCompra', 'costoUnitarioPresupuestado',
  'costoCapturadoEn', 'costoOrigen', 'costoVersion', 'costoStockReferencia',
  'costoUnitario', 'costoCompra', 'compra', 'precioCompra', 'precio_compra',
  'costoUnitarioAntesPreparacion', 'comisionCostoHistoricoPendiente'];
const costTotalFields = ['costoTotalCompra', 'costoTotal', 'costo'];
const physicalSaleField = /^(?:entreg|instal|devuelt|devol|custodia|rendicion|stock|inventari|remito|recib|enTecnico|danada|faltante)/i;
const blockedSaleStates = new Set(['anulada', 'anulado', 'cancelada', 'cancelado']);
const blockedPaymentStates = new Set(['pago_total', 'seniado', 'señado', 'sin_cargo']);
const fail = (message, statusCode = 409, code = 'SV_OT_CLOSED_PRODUCTS') =>
  Object.assign(Error(message), { statusCode, code });

function marked(row) {
  return row?.correccionMaterialId != null || row?.correccionMaterialOTKey != null;
}

function differs(before, after, canonical) {
  const corrections = order => Array.isArray(order?.materiales) ? order.materiales.filter(marked) : [];
  return canonical(corrections(before)) !== canonical(corrections(after));
}

function split(rows, otKey, sale = false) {
  if (rows != null && (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row)))) {
    throw fail('Los renglones históricos requieren revisión.');
  }
  const historical = [], corrections = new Map();
  for (const row of rows || []) {
    if (!marked(row) || (sale && row.correccionMaterialOTKey !== otKey)) {
      historical.push(row);
      continue;
    }
    const id = row.correccionMaterialId;
    if (row.correccionMaterialOTKey !== otKey || typeof id !== 'string' ||
        !/^mfix_[a-fA-F0-9]{32}$/.test(id) || corrections.has(id)) {
      throw fail('El vínculo de un renglón de corrección requiere revisión.');
    }
    corrections.set(id, row);
  }
  return { historical, corrections };
}

function validatePair(material, item, saleKey, saleId) {
  if (!item || material.adicionalOT !== true || material.origen !== 'adicional_ot' ||
      material.destinoVenta !== 'original' || material.ventaDestinoFbKey !== saleKey ||
      material.ventaDestinoId !== saleId || Object.keys(material).some(field => !materialFields.has(field)) ||
      materialText.some(field => Object.hasOwn(material, field) && typeof material[field] !== 'string') ||
      (Object.hasOwn(material, 'esManoDeObra') && typeof material.esManoDeObra !== 'boolean') ||
      Object.keys(item).some(field => physicalSaleField.test(field)) ||
      zeroFields.some(field => Object.hasOwn(material, field) && material[field] !== 0) ||
      falseFields.some(field => Object.hasOwn(material, field) && material[field] !== false)) {
    throw fail('La corrección sólo admite productos sin entrega ni movimientos de stock.');
  }
  if (typeof material.productoKey !== 'string' || !material.productoKey.trim() ||
      typeof material.cod !== 'string' || !material.cod.trim() ||
      !Number.isFinite(material.qty) || material.qty <= 0 ||
      material.qty !== material.vendida || material.qty !== material.cantidad ||
      !Number.isFinite(material.punit) || material.punit < 0 || !Number.isFinite(material.sub) ||
      item.productoKey !== material.productoKey || item.cod !== material.cod ||
      item.qty !== material.qty || item.punit !== material.punit || item.sub !== material.sub ||
      (item.disc ?? 0) !== (material.disc ?? 0) || (item.disc ?? 0) !== 0) {
    throw fail('El producto, la cantidad o el importe no coincide entre la OT y la venta.');
  }
}

function verifyPairs(materials, items, saleKey, saleId) {
  if (materials.size !== items.size) throw fail('La OT y la venta deben corregirse juntas.');
  for (const [id, row] of materials) validatePair(row, items.get(id), saleKey, saleId);
}

function appendedAudit(before, after, canonical) {
  const next = Array.isArray(after) ? after.at(-1) : null;
  return (before == null || Array.isArray(before)) && Array.isArray(after) &&
    after.length === (before?.length || 0) + 1 &&
    canonical(after.slice(0, -1)) === canonical(before || []) &&
    typeof next?.fecha === 'string' && next.fecha.trim() &&
    typeof next.usuario === 'string' && next.usuario.trim() &&
    typeof next.accion === 'string' && next.accion.trim();
}

function preserveCosts(priorItems, nextItems, canonical) {
  for (const [id, prior] of priorItems) {
    const next = nextItems.get(id);
    if (!next || prior.productoKey !== next.productoKey) continue;
    const priorUnit = unit(prior);
    const storedUnit = Number(prior.costoUnitarioCompra);
    const precise = prior.costoVersion === 1 && prior.costoUnitarioCompra != null &&
      Number.isFinite(storedUnit) && costTotalFields.every(field => prior[field] == null ||
        Number(prior[field]) === Money.product(storedUnit, prior.qty));
    const quantityUnit = precise ? storedUnit : priorUnit;
    const validTotal = field => prior.qty === next.qty || prior[field] == null
      ? canonical(prior[field]) === canonical(next[field])
      : quantityUnit !== null && Number(next[field]) === Money.product(quantityUnit, next.qty);
    if (costSnapshotFields.some(field => canonical(prior[field]) !== canonical(next[field])) ||
        costTotalFields.some(field => !validTotal(field))) {
      throw fail('La corrección no puede reemplazar el costo histórico del renglón.');
    }
  }
}

async function authority(read, actor) {
  const [profile, permissions, reset] = await Promise.all([
    read('sv_chat_roles/' + actor.uid),
    read('sv_permisos/admin'),
    read('sv_access_resets/' + actor.uid)
  ]);
  const modules = ['ordentrabajo', 'venta'];
  const blocked = Object.values(permissions?.bloqueados || {});
  if (profile?.activo !== true || profile.rol !== 'admin' || permissions?.indiceVersion !== 2 ||
      modules.some(module => permissions.indiceModulos?.[module] !== true || blocked.includes(module)) ||
      permissions.acciones?.ot?.corregirMateriales === false || permissions.acciones?.ventas?.editar === false ||
      actor.claims.svPasswordChangeRequired === true || reset?.required === true ||
      (reset?.version != null && reset.version !== actor.claims.svAccessVersion)) {
    throw fail('No tenés permiso para corregir productos de una OT completada.', 403, 'SV_OT_CLOSED_PRODUCTS_FORBIDDEN');
  }
  return digest({ profile, permissions, reset });
}

async function noFinancialActivity(read, sale, saleKey) {
  const populated = value => value && (typeof value !== 'object' || Object.keys(value).length > 0);
  if (sale.anulada === true || blockedSaleStates.has(String(sale.estado || '').toLowerCase()) ||
      blockedPaymentStates.has(String(sale.estadoPago || '').toLowerCase()) ||
      [sale.facturada, sale.factura, sale.facturacion, sale.facturaNumero, sale.numeroFactura,
        sale.facturas, sale.facturasAdicionales, sale.notaCredito, sale.pagos, sale.comisionGenerada,
        sale.comisionesGeneradas].some(populated) ||
      ['totalPagado', 'pagado', 'montoPagado'].some(field => sale[field] != null && Number(sale[field]) !== 0) ||
      Number(sale.descuentoGeneral || 0) !== 0 || (sale.items || []).some(row => Number(row.disc ?? row.descuento ?? 0) !== 0) ||
      await read('sv_commission_generation/' + saleKey) !== null) {
    throw fail('La venta tiene una definición comercial. Revisá sus cobros, factura o comisiones.');
  }
  Payments.validateCoverage(await read(Payments.COVERAGE_PATH));
  const target = { ...sale, fbKey: saleKey };
  const buckets = await Promise.all(Payments.queryPaths(target).map(read));
  const ids = new Set(buckets.flatMap(bucket => Object.keys(bucket || {})));
  for (const id of ids) {
    const payment = await read('sisventas/pagos/' + Payments.recordKey(id));
    if (!payment) throw fail('El índice de cobros requiere revisión.');
    if (Payments.belongsToSale(payment, target)) throw fail('La venta tiene cobros registrados.');
  }
}

async function validate({ actor, patch, raw, get, canonical, beforeCommit, path, before, after }) {
  if (!path.startsWith(otRoot) || !closed(after) || actor.mode !== 'user' ||
      actor.claims?.uid !== actor.uid || actor.operation !== 'legacy-atomic' ||
      actor.input?.kind !== 'atomic') {
    throw fail('La OT está cerrada. Para corregir sus productos usá la edición administrativa.');
  }
  const saleKey = before.ventaFbKey, otKey = path.slice(otRoot.length);
  if (typeof saleKey !== 'string' || !saleKey.trim() || /[.#$\[\]/\x00-\x1f\x7f]/.test(saleKey)) {
    throw fail('Falta verificar la venta original de la OT.');
  }
  const salePath = saleRoot + saleKey;
  const allowed = new Set([path + '/materiales', path + '/audit', ...saleFields.map(field => salePath + '/' + field)]);
  const expected = actor.input.expectedHashes;
  if (Object.keys(patch).some(key => !allowed.has(key)) || !Object.hasOwn(patch, path + '/materiales') ||
      !Object.hasOwn(patch, salePath + '/items') || Object.keys(expected || {}).length !== 2 ||
      expected[path] !== digest(before)) {
    throw fail('Verificá la OT y su venta original antes de guardar la corrección.');
  }
  const permissions = await authority(raw, actor);
  const [originalSale, nextSale] = await Promise.all([raw(salePath), get(salePath)]);
  if (!originalSale || !nextSale || expected[salePath] !== digest(originalSale) ||
      typeof before.ventaId !== 'string' || !before.ventaId ||
      originalSale.id !== before.ventaId ||
      ['otId', 'otFbKey', 'otKey', 'ordenTrabajoId', 'ordenTrabajoFbKey']
        .some(field => originalSale[field] != null && originalSale[field] !== otKey)) {
    throw fail('El vínculo de la OT con la venta original requiere revisión.');
  }

  const priorOT = split(before.materiales, otKey);
  const nextOT = split(after.materiales, otKey);
  const priorItems = split(originalSale.items, otKey, true);
  const nextItems = split(nextSale.items, otKey, true);
  if (canonical(priorOT.historical) !== canonical(nextOT.historical) ||
      canonical(priorItems.historical) !== canonical(nextItems.historical)) {
    throw fail('La corrección no puede modificar productos históricos ni entregados.');
  }
  verifyPairs(priorOT.corrections, priorItems.corrections, saleKey, before.ventaId);
  verifyPairs(nextOT.corrections, nextItems.corrections, saleKey, before.ventaId);
  preserveCosts(priorItems.corrections, nextItems.corrections, canonical);
  if (!appendedAudit(before.audit, after.audit, canonical) ||
      !appendedAudit(originalSale.audit, nextSale.audit, canonical)) {
    throw fail('La corrección debe conservar el historial de la OT y la venta.');
  }
  await noFinancialActivity(raw, originalSale, saleKey);
  beforeCommit(async ({ readFresh }) => {
    const [freshOT, freshSale, freshPermissions] = await Promise.all([
      readFresh(path), readFresh(salePath), authority(readFresh, actor)
    ]);
    if (digest(freshOT) !== expected[path] || digest(freshSale) !== expected[salePath] || freshPermissions !== permissions) {
      throw fail('La OT, la venta o los permisos cambiaron. Volvé a abrirlas.', 409, 'SV_CAS_CONFLICT');
    }
    await noFinancialActivity(readFresh, freshSale, saleKey);
  });
}

module.exports = { differs, noFinancialActivity, validate };
