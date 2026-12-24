'use strict';
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { readActiveApp } = require('./helpers/active-app');
const { create: createLab } = require('./helpers/sale-delete-native-http-lab.cjs');
const LaborWrites = require('../js/core/labor-writes.js');
const SaleWriter = require('../js/core/sale-writer.v1.js');

const sourceRoot = path.resolve(__dirname, '..');
const otPath = 'sisventas/ordenes_trabajo/ot';
const salePath = 'sisventas/ventas/sale';
const activeApp = readActiveApp().source;

function appFunction(name) {
  const start = activeApp.search(new RegExp('^(?:async )?function ' + name + '\\(', 'm'));
  assert.ok(start >= 0, 'Falta la función activa ' + name);
  const rest = activeApp.slice(start);
  const next = rest.slice(1).search(/^(?:async )?function [\w$]+\(/m);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

async function saveAdditional({ permit = true, concurrentEdit = false, omitOTBaseline = false, saleOwner = 'u', pointOrigin = false, originDenied = false, claimScope = false } = {}) {
  const sale = {
    id: 'SP-FICTICIA', responsableUid: saleOwner, clienteFbKey: 'client',
    subtotal: 0, iva: 0, total: 0, items: [], ...(claimScope?{reclamoKey:'claim',conIva:false,audit:[]}: {})
  };
  const ot = {
    id: 'OT-FICTICIA', origen: 'venta', ventaFbKey: 'sale', ventaId: sale.id,
    clienteFbKey: 'client', estado: 'pendiente', materiales: [], audit: [], ...(claimScope?{origen:'reclamo',reclamoKey:'claim'}:{})
  };
  const lab = await createLab({
    sourceRoot, mode: 'targeted',
    input: { ventas: { sale }, ordenes_trabajo: { ot }, pagos: {}, presupuestos: {}, reclamos:claimScope?{claim:{otKey:'ot',ventaFbKey:'sale'}}:{} }
  });
  try {
    const grants = {
      indiceVersion: 2, indiceRevision: 1, indiceModulos: { ordentrabajo: true, venta: true, soporte:true },
      acciones: { ot: { corregirMateriales: permit }, ventas: { editar: true } }
    };
    lab.set('sv_chat_roles/u/rol', 'administrativo');
    lab.set('sv_usuarios/profile/rol', 'administrativo');
    lab.set('sv_permisos/administrativo', grants);
    const requests = [];let saleReads=0;
    const forbidden = () => assert.fail('El guardado debe usar el gateway');
    const sdk = {
      ref: (_, key) => key,
      get: async key => { if(pointOrigin && key===salePath){assert.fail('La venta ajena usa sólo consulta puntual autorizada');}return { val: () => lab.get(key) }; },
      set: forbidden, update: forbidden, remove: forbidden, push: forbidden, runTransaction: forbidden
    };
    const ctx = {
      currentRole: 'administrativo', currentUser: 'Administración ficticia', currentUserUid: 'u',
      PERMISOS_ROLES: { administrativo: grants },
      fbAuth: { currentUser: { uid: 'u' } }, fbDB: {}, fbRef: sdk.ref, fbGet: sdk.get,
      FB_PATHS: { ordenesTrabajo: 'sisventas/ordenes_trabajo', ventas: 'sisventas/ventas' },
      otEstaCerrada: () => false, otResolverOrigen:order=>order.origen,
      otBuscarVentaOrigen: () => ({ ...sale, fbKey: 'sale' }),
      spVentaTieneDefinicionComercial: () => false,
      tienePermiso: action => grants.acciones.ot[action.split('.')[1]] === true,
      svFechaLocalISO: () => '2026-12-03',
      _redondearPrecioActual: value => Math.round(value * 100) / 100,
      spIntegrarMaterialesOT: (_, order) => order.materiales.map(material => ({
        ...material, qty: 1, punit: 5000, sub: 5000, disc: 0, costoUnitarioCompra: 1800
      })),
      SVSaleCosts: { prepare: record => record },
      SVCommercialDocument: { preserve: record => record },
      SVClientAccountHost: { start: async () => {}, coordinated: () => false },
      crypto: webcrypto, URL, TextEncoder, Uint8Array, AbortSignal, Set, Map, JSON,
      document: { addEventListener() {} },
      SISVENTAS_FUNCTIONS: { cotizadorProveedor: 'https://fixture.invalid' },
      SVServiceAuth: { headers: async headers => ({ ...headers, Authorization: 'Bearer FICTITIOUS_DELETE_LAB' }) },
      fetch: async (url, options) => {
        assert.equal(url, 'https://fixture.invalid/laboral/escritura');
        const body = JSON.parse(options.body);
        requests.push(body);
        if (concurrentEdit && requests.length === 1) {
          lab.set(otPath + '/observaciones', 'Edición concurrente');
        }
        try {
          const actor = await lab.gateway.authorize({
            method: 'POST', url: '/laboral/escritura',
            headers: { authorization: options.headers.Authorization }
          });
          return Response.json(await lab.gateway.write(actor, body));
        } catch (error) {
          return Response.json({ ok: false, mensaje: error.message, code: error.code }, {
            status: error.statusCode || 500
          });
        }
      }
    };
    if(pointOrigin)ctx.SVOTSaleOrigin={refresh:async actual=>{assert.equal(actual.ventaFbKey,'sale');assert.equal(actual.fbKey,'ot');return originDenied?{status:'restricted',record:null}:{status:'ready',record:{...lab.get(salePath),fbKey:'sale'}};}};
    if(claimScope){ctx.spIntegrarMaterialesOT=vm.runInNewContext('('+appFunction('spIntegrarMaterialesOT')+')',{_redondearPrecioActual:ctx._redondearPrecioActual});ctx.SVSaleCosts=require('../js/core/sale-costs.v1.js').create({obtenerProductoPorCodigoVenta:()=>({compraARS:1800}),obtenerCostoUnitarioVenta:()=>1800});ctx.garantiaSnapshotVenta=r=>r.items?.forEach(i=>{i.garantiaConfig={tipo:'nueva'};i.garantiaLinea={meses:12};});}
    ctx.window = ctx;
    ctx.SVLaborWrites = LaborWrites.create(ctx);
    ctx.SVLaborWrites.install({ sdk });
    const writer = SaleWriter.create(ctx);
    // El control negativo simula el caller anterior. El positivo ejecuta la función activa intacta.
    ctx.SVSaleWriter = omitOTBaseline
      ? { ...writer, commit: ({ relatedBaselines, ...input }) => writer.commit(input) }
      : writer;
    vm.createContext(ctx);
    for (const name of ['otPuedeCorregirProductos', 'otOriginalesDeConfirmacion','_svCargaOperacion_otGuardarCorreccionProductos']) {
      vm.runInContext(appFunction(name), ctx);
    }
    assert.equal(ctx.SVLaborWrites.intersects(otPath + '/materiales'), false);
    assert.equal(lab.runtime.guard.affects(otPath + '/materiales'), true);

    const row = {
      cod: 'FICTICIO', desc: 'Fuente ficticia', productoKey: 'fixture',
      qty: 1, vendida: 1, punit: 5000, sub: 5000, ...(claimScope?{cantidad:1,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false,adicionalOT:true,origen:'adicional_ot',destinoVenta:'original',ventaDestinoFbKey:'sale',ventaDestinoId:sale.id,agregadoEn:'2026-12-04',agregadoPor:'Fixture'}:{})
    };
    const result = await ctx._svCargaOperacion_otGuardarCorreccionProductos(
      { ...ot, fbKey: 'ot' }, [row], 'Adicional ficticio', undefined, claimScope?{adicional:true}:undefined
    ).then(() => null, error => error);
    return {
      error: result,
      expected: requests.map(request => Object.keys(request.expectedHashes).sort()),
      commits: lab.commits.length,
      savedOT: lab.get(otPath),
      savedSale: lab.get(salePath)
    };
  } finally {
    await lab.close();
  }
}

function assertNoAdditional(result) {
  assert.equal(result.commits, 0);
  assert.equal(result.savedOT.materiales.length, 0);
  assert.equal(result.savedSale.items.length, 0);
}

test('Administrativo guarda el adicional en la venta y la OT en una escritura con Cuenta sin iniciar', async () => {
  const result = await saveAdditional();
  assert.ifError(result.error);
  assert.deepEqual(result.expected, [[otPath, salePath]]);
  assert.equal(result.commits, 1);
  assert.equal(result.savedOT.materiales.length, 1);
  assert.equal(result.savedSale.items.length, 1);
  assert.equal(result.savedOT.materiales[0].productoKey, 'fixture');
  assert.equal(result.savedSale.items[0].cod, 'FICTICIO');
  assert.equal(result.savedSale.total, 5000);
});

test('el gateway rechaza enviar cambios de la OT sin verificar su original', async () => {
  const result = await saveAdditional({ omitOTBaseline: true });
  assert.equal(result.error?.message, 'Falta verificar un registro del guardado');
  assert.deepEqual(result.expected, [[salePath]]);
  assertNoAdditional(result);
});

test('sin permiso específico no se envía el guardado', async () => {
  const result = await saveAdditional({ permit: false });
  assert.match(result.error?.message, /permiso/);
  assert.deepEqual(result.expected, []);
  assertNoAdditional(result);
});

test('una edición concurrente de la OT impide actualizar la venta y conserva la edición', async () => {
  const result = await saveAdditional({ concurrentEdit: true });
  assert.match(result.error?.message, /cambió/);
  assert.deepEqual(result.expected, [[otPath, salePath]]);
  assert.equal(result.savedOT.observaciones, 'Edición concurrente');
  assertNoAdditional(result);
});

test('Administrativo no reasigna al agregar un material a una OT de venta ajena',async()=>{const r=await saveAdditional({saleOwner:'another'});assert.ifError(r.error);assert.equal(r.savedSale.responsableUid,'another');assert.equal(r.commits,1);});

test('Administrativo usa origen puntual fresco para todas las relecturas CAS',async()=>{const r=await saveAdditional({saleOwner:'another',pointOrigin:true});assert.ifError(r.error);assert.equal(r.commits,1);assert.equal(r.savedSale.responsableUid,'another');});
test('Origen puntual denegado conserva venta y OT sin escritura',async()=>{const r=await saveAdditional({pointOrigin:true,originDenied:true});assert.match(r.error.message,/verificar la venta/);assertNoAdditional(r);});

test('reclamo ajeno usa propósito acotado desde caller y costos reales sin garantías nuevas ni lectura SDK de venta',async()=>{const r=await saveAdditional({saleOwner:'another',pointOrigin:true,claimScope:true});assert.ifError(r.error);assert.equal(r.commits,1);assert.equal(r.savedSale.total,5000);assert.equal(r.savedSale.responsableUid,'another');assert.equal(r.savedSale.items.length,1);assert.equal(r.savedSale.items[0].costoUnitarioCompra,1800);assert.equal(r.savedSale.items[0].garantiaConfig,undefined);assert.equal(r.savedOT.materiales[0].entregada,0);assert.equal(r.savedOT.materiales[0].instalada,0);});
