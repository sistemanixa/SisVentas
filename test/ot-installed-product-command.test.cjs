'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { digest } = require('../cotizador/labor-guard');
const { create } = require('../cotizador/ot-installed-product-command');
const Materials = require('../cotizador/ot-material-state');
const Stock = require('../cotizador/ot-material-correction-stock-model');
const Pricing = require('../cotizador/commercial-models/ot-product-quote.v1');
const Rules = require('../scripts/lib/ot-installed-product-correction-rules.cjs');
const { create: createLab } = require('./helpers/sale-delete-native-http-lab.cjs');

const otPath = 'sisventas/ordenes_trabajo/ot';
const salePath = 'sisventas/ventas/sale';
const oldPath = 'sisventas/inventario_operativo/old';
const newPath = 'sisventas/inventario_operativo/replacement';
const checkPath = 'sv_ot_checklists/ot';
const catalogPath = 'sisventas/productos/replacement';
const actorRequest = { method: 'POST', url: '/operaciones/ot/corregir-producto-instalado',
  headers: { authorization: 'Bearer FICTITIOUS_DELETE_LAB' } };

async function fixture(t, { payment = false, newStock = 3 } = {}) {
  const quantity = 1;
  const line = { cod: 'P-OLD', desc: 'Material anterior', qty: quantity, punit: 100, sub: 100,
    disc: 0, costoUnitarioCompra: 20, costoTotalCompra: 20, costoVersion: 1,
    garantiaLinea: 'garantia-original', garantiaConfig: { estado: 'si', meses: 24 } };
  const unchanged = { cod: 'P-OTHER', desc: 'Otro renglón', qty: 1, punit: 50, sub: 50, costoUnitarioCompra: 10 };
  const material = { cod: line.cod, desc: line.desc, qty: quantity, vendida: quantity, cantidad: quantity,
    punit: line.punit, sub: line.sub, entregada: quantity, instalada: quantity,
    custodiaActiva: true, custodiaClasificada: true, adicionalOT: true,
    origen: 'adicional_ot', destinoVenta: 'original', stockRevision: 1, stockPendiente: false };
  material.stockRegistro = Materials.legacyReceiptIdentity({ otKey: 'ot', rowKey: '0', productKey: 'old', row: material });
  const receipt = { revision: 1, instalada: 1, deReserva: 0, deGeneral: 1, enReserva: 0, ot: 'ot', venta: 'sale' };
  const originalAudit = { fecha: '2026-11-26', usuario: 'Administrador ficticio', accion: 'Cierre' };
  const catalog = { codigo: 'P-REPLACEMENT', nombre: 'Equipo nuevo', unidad: 'Unidad', activo: true,
    compraARS: 30, ventaARS: 150, garantiaConfig: { estado: 'si', meses: 12 } };
  const f = await createLab({
    mode: 'targeted',
    input: {
      ventas: { sale: { id: 'V-TEST', otId: 'ot', clienteFbKey: 'client', responsableUid: 'u',
        items: [line, unchanged], subtotal: 150, total: 150, iva: 0, descuento: 0,
        conIva: false, estadoInst: 'instalado', audit: [originalAudit] } },
      ordenes_trabajo: { ot: { id: 'OT-TEST', ventaId: 'V-TEST', ventaFbKey: 'sale', estado: 'completada',
        clienteFbKey: 'client', responsableUid: 'u', materiales: [material],
        firmaClienteUrl: 'firma-original', fechaCierre: '2026-11-26', audit: [originalAudit] } },
      productos: { old: { codigo: 'P-OLD', nombre: 'Material anterior', compraARS: 123, ventaARS: 999 },
        replacement: catalog },
      inventario_operativo: {
        old: { general: 2, reservado: 0, consumido: 1,
          asignaciones: { sale: { reservado: 0, consumido: 1, liberado: 0 } },
          rendicionesOT: { [material.stockRegistro]: receipt } },
        replacement: { general: newStock, reservado: 0, consumido: 0 },
        unrelated: { general: 8, reservado: 0, consumido: 0 }
      },
      pagos: payment ? { payment: { ventaFbKey: 'sale', monto: 150 } } : {},
      config: { tipoCambio: { oficial: 1500 }, preferencias: { margenProductoDefault: 30 } }
    }
  });
  t.after(() => f.close());
  f.set('sv_operational_read_config', { schema: 1, ready: true });
  const Operational = require('../cotizador/operational-read-model');
  for (const [key, row] of Object.entries(f.get('sisventas/inventario_operativo'))) {
    f.set('sisventas/compras_resumen/inventario_operativo/' + key, Operational.summary('inventario_operativo', row));
  }
  f.set(checkPath, { revision: 4, checks: { preparacion: [true] } });
  f.set('sv_permisos/admin/acciones/ot/corregirMateriales', true);
  f.set('sv_permisos/admin/acciones/ventas/editar', true);
  const command = create({ guard: f.runtime.guard, store: f.runtime.store, stockPlan: Stock.plan,
    quoteProduct: Pricing.quoteProduct, now: () => 1796299007000, enabled: true });
  const actor = await f.gateway.authorize(actorRequest);
  const body = ({ replacement = false, quantity = 2 } = {}) => ({
    id: 'fictitious-installed-correction', otKey: 'ot', rowIndex: 0,
    productKey: replacement ? 'replacement' : 'old', quantity,
    expectedOTHash: digest(f.get(otPath)), expectedSaleHash: digest(f.get(salePath)),
    ...(replacement ? { expectedProductHash: digest(f.get(catalogPath)), expectedUnitPrice: 150 } : {})
  });
  return { f, command, actor, body, line, unchanged, material, receipt };
}

test('cantidad corrige una OT y venta existentes conservando garantía, costo unitario y confirmación original', async t => {
  const { f, command, actor, body, line, unchanged, material, receipt } = await fixture(t);
  const input = body();
  const expected = { ok: true, committed: true, operationId: input.id, otKey: 'ot', ventaKey: 'sale', rowIndex: 0 };
  assert.deepEqual(await command.execute(actor, input), expected);
  assert.deepEqual(await command.execute(actor, input), expected);
  assert.equal(f.commits.length, 1);
  const savedOT = f.get(otPath), savedSale = f.get(salePath), inventory = f.get(oldPath);
  assert.equal(savedOT.materiales[0].instalada, 2);
  assert.equal(savedOT.materiales[0].entregada, 2);
  assert.equal(savedOT.estado, 'completada');
  assert.equal(savedOT.firmaClienteUrl, 'firma-original');
  assert.equal(savedOT.fechaCierre, '2026-11-26');
  assert.deepEqual(savedOT.audit.at(-1).renglonAnterior, material);
  assert.deepEqual(savedSale.items[1], unchanged);
  assert.equal(savedSale.items[0].punit, 100);
  assert.equal(savedSale.items[0].costoUnitarioCompra, 20);
  assert.equal(savedSale.items[0].costoTotalCompra, 40);
  assert.deepEqual(savedSale.items[0].garantiaConfig, line.garantiaConfig);
  assert.equal(savedSale.items[0].garantiaLinea, line.garantiaLinea);
  assert.equal(savedSale.total, 250);
  assert.deepEqual(f.get(checkPath), { revision: 4, checks: { preparacion: [true] } });
  assert.equal(inventory.general, 1);
  assert.equal(inventory.consumido, 2);
  assert.equal(inventory.rendicionesOT[material.stockRegistro], undefined);
  assert.deepEqual(inventory.correccionesOT[input.id].receiptBeforeSnapshot, receipt);
  const rootReads = f.calls.filter(call => call.method === 'GET' && /^sisventas\/[^/]+$/.test(call.path));
  assert(rootReads.length > 0);
  assert(rootReads.every(call => call.query), 'Sólo consultas acotadas por vínculo o código');
});

test('reemplazo deriva importe y costo del catálogo, restaura sólo el consumo original y protege terceros', async t => {
  const { f, command, actor, body } = await fixture(t);
  const beforeUnrelated = f.get('sisventas/inventario_operativo/unrelated');
  const input = body({ replacement: true });
  assert.equal((await command.execute(actor, input)).committed, true);
  assert.equal(f.commits.length, 1);
  const row = f.get(otPath).materiales[0], sale = f.get(salePath);
  assert.equal(row.productoKey, 'replacement');
  assert.equal(row.instalada, 2);
  assert.equal(sale.total, 350);
  assert.equal(sale.items[0].punit, 150);
  assert.equal(sale.items[0].costoTotalCompra, 60);
  assert.equal(sale.items[0].garantiaConfig.meses, 12);
  assert.equal(f.get(oldPath).general, 3);
  assert.equal(f.get(newPath).general, 1);
  assert.deepEqual(f.get('sisventas/inventario_operativo/unrelated'), beforeUnrelated);
  assert.equal(f.commits[0].override.token.svOTInstalledProductVersion, 1);
});

test('un precio distinto, un pago vinculado, falta de permiso o stock insuficiente niegan sin commit', async t => {
  for (const scenario of [
    { manipulates: f => f.set('sv_permisos/admin/acciones/ventas/editar', false), error: /permiso/ },
    { opts: { payment: true }, error: /cobros/ },
    { opts: { newStock: 0 }, error: /stock disponible/ },
    { wrongPrice: true, error: /cambiaron/ }
  ]) {
    const { f, command, actor, body } = await fixture(t, scenario.opts);
    const input = body({ replacement: true });
    if (scenario.wrongPrice) input.expectedUnitPrice = 149;
    scenario.manipulates?.(f);
    await assert.rejects(command.execute(actor, input), scenario.error);
    assert.equal(f.commits.length, 0);
  }
});

test('rechaza permisos cambiados y no acepta montos o parches como autoridad de cliente', async t => {
  const { f, command, actor, body } = await fixture(t);
  const input = body();
  await assert.rejects(command.execute(actor, { ...input, value: { [salePath + '/total']: 0 } }), /cantidad/);
  let roleReads = 0;
  f.control.beforeRead = path => {
    if (path === 'sv_permisos/admin' && ++roleReads === 3) f.set(path + '/acciones/ot/corregirMateriales', false);
  };
  await assert.rejects(command.execute(actor, input), /permiso/);
  assert.equal(f.commits.length, 0);
});

test('la Rules candidata deja sus dominios en alcance por registro', () => {
  assert.throws(() => Rules.build({ rules: { '.write': true, sisventas: {} } }), /padre/);
  const rules = {
    rules: { sisventas: { ventas: { '.write': 'ventas', $sale: { '.write': 'venta' } },
      ordenes_trabajo: { '.write': false, $ot: { '.write': 'ot' } },
      inventario_operativo: { '.write': false, $product: { '.write': 'stock' } } } }
  };
  const result = Rules.build(rules).rules.sisventas;
  assert.equal(result.ordenes_trabajo['.write'], false);
  assert.equal(result.inventario_operativo['.write'], false);
  assert.match(result.ventas.$sale.items['.write'], /\$sale === auth\.token\.svOTInstalledProductSale/);
  assert.doesNotMatch(result.ventas.$sale['.write'], /svOTInstalledProductVersion === 1/);
  assert.match(result.inventario_operativo.$product['.write'], /\$product === auth\.token\.svOTInstalledProductOld/);
});
