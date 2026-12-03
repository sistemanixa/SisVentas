'use strict';

// Offline candidate against an independently verified Rules snapshot.
const Fence = require('../../cotizador/labor-fence-policy');
const Writer = require('./sale-delete-targeted-writer-rules.cjs');
const absent = value => value === undefined || value === false || value === 'false';
const allowed = (node, key) => node && Object.hasOwn(node, key) ? String(node[key]) : 'false';
const version = 'auth.token.svOTInstalledProductVersion';
const legacy = 'auth == null || ' + version + ' !== 1';
const claim = field => 'auth.token.svOTInstalledProduct' + field;
const cfg = "root.child('sv_permisos/admin')";
const user = "root.child('sv_chat_roles').child(auth.uid)";
const reset = "root.child('sv_access_resets').child(auth.uid)";
const otPath = base => base + ".child('sisventas/ordenes_trabajo').child(" + claim('OT') + ')';
const salePath = base => base + ".child('sisventas/ventas').child(" + claim('Sale') + ')';
const leafKey = node => {
  const keys = Object.keys(node || {}).filter(key => /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(key));
  if (keys.length !== 1) throw Error('No se pudo verificar una regla de registros individual.');
  return keys[0];
};

function and(values) { return values.map(value => '(' + value + ')').join(' && '); }

function common(depth) {
  const after = 'newData' + '.parent()'.repeat(depth);
  const receipt = after + ".child('sv_labor_receipts').child(auth.token.opId).child('result')";
  return and([
    'auth != null', version + ' === 1', Fence.fence(depth, Fence.userActor),
    'auth.token.svLaborWriterSchema === 2', 'auth.token.svClientAccountsWriterVersion === 1',
    'auth.token.svPaymentIndexVersion === 1',
    user + ".child('activo').val() === true", user + ".child('rol').val() === 'admin'",
    cfg + ".child('indiceVersion').val() === 2",
    cfg + ".child('indiceRevision').val() === " + claim('PermissionRevision'),
    cfg + ".child('indiceModulos/ordentrabajo').val() === true",
    cfg + ".child('indiceModulos/venta').val() === true",
    cfg + ".child('acciones/ot/corregirMateriales').val() !== false",
    cfg + ".child('acciones/ventas/editar').val() !== false",
    'auth.token.svPasswordChangeRequired !== true', reset + ".child('required').val() !== true",
    '!' + reset + ".child('version').exists() || " + reset + ".child('version').val() === auth.token.svAccessVersion",
    otPath('root') + ".child('ventaFbKey').val() === " + claim('Sale'),
    otPath(after) + ".child('ventaFbKey').val() === " + claim('Sale'),
    salePath('root') + '.exists()', salePath(after) + '.exists()',
    receipt + ".child('committed').val() === true",
    receipt + ".child('operationId').val() === auth.token.opId",
    receipt + ".child('otKey').val() === " + claim('OT'),
    receipt + ".child('ventaKey').val() === " + claim('Sale')
  ]);
}

function gateExisting(node) {
  if (!absent(node['.write'])) node['.write'] = and([legacy, allowed(node, '.write')]);
}

function allowCorrection(node, rule) {
  const old = allowed(node, '.write');
  node['.write'] = '(' + and([legacy, old]) + ') || (' + rule + ')';
}

function build(input) {
  const rules = structuredClone(input);
  const root = rules?.rules, main = root?.sisventas;
  if (!main || !absent(root['.write']) || !absent(main['.write'])) throw Error('Permiso de escritura en un padre.');
  const ot = main.ordenes_trabajo, sales = main.ventas, inventory = main.inventario_operativo;
  if (!ot || !sales || !inventory || !absent(ot['.write']) || !absent(inventory['.write'])) {
    throw Error('Faltan reglas de OT, venta o inventario con alcance por registro.');
  }
  const otKey = leafKey(ot), saleKey = leafKey(sales), productKey = leafKey(inventory);
  const otRecord = ot[otKey], saleRecord = sales[saleKey], productRecord = inventory[productKey];

  allowCorrection(otRecord, and([
    common(3), Writer.maintained(3), otKey + ' === ' + claim('OT'),
    'data.exists()', 'newData.exists()', "newData.child('id').val() === data.child('id').val()",
    "newData.child('estado').val() === data.child('estado').val()",
    "newData.child('ventaId').val() === data.child('ventaId').val()"
  ]));
  gateExisting(sales);
  gateExisting(saleRecord);
  const fields = ['audit', 'descuento', 'items', 'iva', 'subtotal', 'total', '_svReadRevision', '_svReadOperation'];
  for (const [field, child] of Object.entries(saleRecord)) {
    if (!field.startsWith('.') && !fields.includes(field) && child && typeof child === 'object') gateExisting(child);
  }
  for (const field of fields) {
    saleRecord[field] ||= {};
    const isNumber = ['descuento', 'iva', 'subtotal', 'total', '_svReadRevision'].includes(field);
    allowCorrection(saleRecord[field], and([
      common(4), Writer.maintained(4), saleKey + ' === ' + claim('Sale'),
      isNumber ? 'newData.isNumber()' : 'newData.exists()'
    ]));
  }
  allowCorrection(productRecord, and([
    common(3), productKey + ' === ' + claim('Old') + ' || ' + productKey + ' === ' + claim('New'),
    'data.exists()', 'newData.exists()', "newData.child('general').isNumber()",
    "newData.child('general').val() >= 0", "newData.child('reservado').isNumber()",
    "newData.child('reservado').val() >= 0", "newData.child('consumido').isNumber()",
    "newData.child('consumido').val() >= 0"
  ]));
  const otSummary = main.listados_resumen?.ordenes_trabajo;
  const stockSummary = main.compras_resumen?.inventario_operativo;
  if (otSummary && stockSummary) {
    const otSummaryKey = leafKey(otSummary), stockSummaryKey = leafKey(stockSummary);
    const summaryOT = otSummary[otSummaryKey], summaryStock = stockSummary[stockSummaryKey];
    const after = 'newData.parent().parent().parent().parent()';
    const inventoryRecord = after + ".child('sisventas/inventario_operativo').child(" + stockSummaryKey + ')';
    allowCorrection(summaryOT, and([
      common(4), Writer.maintained(4), otSummaryKey + ' === ' + claim('OT'),
      'newData.exists()', otPath(after) + ".child('_svListOperation').val() === auth.token.opId",
      "newData.child('_svListRevision').val() === " + otPath(after) + ".child('_svListRevision').val()"
    ]));
    allowCorrection(summaryStock, and([
      common(4), stockSummaryKey + ' === ' + claim('Old') + ' || ' + stockSummaryKey + ' === ' + claim('New'),
      'newData.exists()', inventoryRecord + ".child('_svReadOperation').val() === auth.token.opId",
      "newData.child('_svReadRevision').val() === " + inventoryRecord + ".child('_svReadRevision').val()"
    ]));
  }
  return rules;
}

module.exports = { build };
