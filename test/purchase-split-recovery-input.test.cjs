'use strict';

const { test } = require('node:test');
const a = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Input = require('../cotizador/purchase-split-recovery-input');
const Graph = require('../cotizador/sale-delete-target-index');
const F = require('../cotizador/sale-financial-dependencies-model');
const stamp = 1796460000000;
const LIST = 'sisventas/listas_materiales/';
const ORDER = 'sisventas/ordenes/';
const INV = 'sisventas/inventario_operativo/';

test('server model is byte-identical to the browser and both backend entry points resolve it inside cotizador', () => {
  const client = path.join(__dirname, '../js/core/purchase-split-model.js');
  const server = path.join(__dirname, '../cotizador/commercial-models/purchase-split-model.v1.js');
  a.deepEqual(fs.readFileSync(server), fs.readFileSync(client));
  const expected = "require('./commercial-models/purchase-split-model.v1')";
  for (const name of ['purchase-preparation-split-plan.js', 'purchase-split-recovery-input.js']) {
    const source = fs.readFileSync(path.join(__dirname, '../cotizador', name), 'utf8');
    a.ok(source.includes(expected), name);
    a.doesNotMatch(source, /require\(['"]\.\.\/js\//);
  }
});

function fixture(entries, queries = {}) {
  const values = new Map(Object.entries(entries));
  const readPaths = [], queried = [];
  const coverage = { ready: true, schema: 2, revision: 8, generation: 'fixture_generation',
    records: 10, sourceAccumulator: '0'.repeat(64) };
  values.set(Graph.ROOT + '/coverage', coverage);
  values.set(Graph.ROOT + '/coverage/revision', coverage.revision);
  values.set(Graph.CONFIG, { ready: true, schema: 2, writerSchema: 1, generation: coverage.generation });
  for (const [path, value] of Object.entries(entries)) {
    if (!path.startsWith(INV)) values.set(Graph.recordPath(path) + '/sourceHash', Graph.image(path, value).sourceHash);
  }
  const read = async path => {
    readPaths.push(path);
    a.notEqual(path, 'sisventas');
    a.notEqual(path, ORDER.slice(0, -1));
    a.notEqual(path, LIST.slice(0, -1));
    return structuredClone(values.has(path) ? values.get(path) : null);
  };
  const query = async (path, field, value) => {
    a.equal(path, ORDER.slice(0, -1));
    a.equal(field, 'listaMaterialesId');
    queried.push(value);
    if (queries[value] instanceof Error) throw queries[value];
    return structuredClone(queries[value] ?? null);
  };
  return { values, read, query, readPaths, queried, plan: (kind, input) => Input.plan({
    request: { schema: 1, kind, operationId: 'fixture_op_one', input }, read, query, stamp, actor: 'admin_qa'
  }) };
}

function splitRows() {
  const child = sale => ({ ventaFbKey: sale, estado: 'preparacion', compraConjuntaId: 'joint',
    _svReadRevision: 2, _svReadOperation: 'old_join', items: [{ productoKey: 'P', codigo: 'P', linea: 0, proveedorKey: 'E' }] });
  return {
    [LIST + 'joint']: { estado: 'preparacion', origen: 'conjunta', _svReadRevision: 4, _svReadOperation: 'old_join',
      sources: [{ listId: 'A', ventaFbKey: 'saleA', revenue: 20, baseline: 10 },
        { listId: 'B', ventaFbKey: 'saleB', revenue: 40, baseline: 10 }],
      simuladorParaguay: { version: 6, parameters: { usd: 1000 },
        rows: [{ sourceListId: 'A', key: 'P|A:0|E', qty: 1, agreed: 2 }],
        extras: [{ productKey: 'P', qty: 1 }] } },
    [LIST + 'A']: child('saleA'), [LIST + 'B']: child('saleB')
  };
}
test('joint split freshly rejects changed coverage instead of its memoized revision',async()=>{const entries=splitRows(),db=fixture(entries);await a.rejects(()=>Input.plan({request:{schema:1,kind:'joint-split',operationId:'fixture_op_one',input:{listKey:'joint',expectedHash:F.sourceDigest(entries[LIST+'joint'])}},actor:'admin_qa',stamp,read:db.read,query:async(...args)=>{const old=await db.query(...args);const p=Graph.ROOT+'/coverage';db.values.set(p,{...db.values.get(p),revision:9});db.values.set(p+'/revision',9);return old;}}),{code:'SV_PURCHASE_JOURNAL_REVIEW'});});

test('historical partial receipt derives only the missing stock effect and preserves its original receipt identity',async()=>{
  const id='r_1796459999800_demo',ts=stamp-200,orderKey='plan_demo_order',admission='compra_'+orderKey;
  const items=['A','B'].map(productoKey=>({productoKey,codigo:'SKU'+productoKey,descripcion:'Ficticio '+productoKey,cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:9}));
  const order={numero:'OC-ficticia',estado:'enviada',items,recepcionPendiente:{id,ts,fecha:'2026-12-05',usuario:'Operador ficticio',movements:items.map((item,index)=>({index,item:structuredClone(item),qty:1,costoUnitarioReal:12,proveedor:'Proveedor histórico',proveedorKey:'provider0'}))}};
  const entries={[ORDER+orderKey]:order,[INV+'A']:{enCompra:1,general:4,reservado:0,operaciones:{[admission]:stamp-400,[id]:ts}},[INV+'B']:{enCompra:2,general:3,reservado:0,operaciones:{[admission]:stamp-400}}},db=fixture(entries);
  function leaves(path,value){if(value&&typeof value==='object'){for(const[k,v]of Object.entries(value))leaves(path+'/'+k,v);}else db.values.set(path,value);}
  for(const[path,value]of Object.entries(entries))leaves(path,value);
  const result=await db.plan('recover-journal',{target:'order',key:orderKey,expectedHash:F.sourceDigest(order)});
  a.deepEqual(result.records.map(row=>row.path),[INV+'B',ORDER+orderKey]);a.equal(result.records[0].after.general,4);a.equal(result.records[0].after.enCompra,1);a.equal(result.records[1].after.recepciones[0].id,id);a.equal(result.records[1].after.recepcionPendiente,undefined);a.equal(db.values.get(INV+'A').general,4);
});

test('joint split checks only parent and child orders and rejects stale originals and failed reads', async () => {
  const entries = splitRows(), hash = F.sourceDigest(entries[LIST + 'joint']);
  const db = fixture(entries);
  const result = await db.plan('joint-split', { listKey: 'joint', expectedHash: hash });
  a.deepEqual(db.queried.sort(), ['A', 'B', 'joint']);
  a.deepEqual(result.records.map(row => row.path), ['joint', 'A', 'B', 'ST_fixture_op_one'].map(id => LIST + id));
  a.equal(result.preconditions.length, 1);
  a.equal(db.readPaths.filter(path => path === LIST + 'joint').length, 1);
  await a.rejects(db.plan('joint-split', { listKey: 'joint', expectedHash: '0'.repeat(64) }), { statusCode: 409 });
  await a.rejects(fixture(entries, { A: new Error('denied') }).plan('joint-split', { listKey: 'joint', expectedHash: hash }),
    { statusCode: 503 });
  await a.rejects(fixture(entries, { A: { unrelated: { listaMaterialesId: 'elsewhere' } } })
    .plan('joint-split', { listKey: 'joint', expectedHash: hash }), { statusCode: 409 });
});

test('materialization validates source coordinates, pins the source Graph hash and writes only the selected child', async () => {
  const original = splitRows(), db = fixture(original);
  const split = await db.plan('joint-split', { listKey: 'joint', expectedHash: F.sourceDigest(original[LIST + 'joint']) });
  const entries = Object.fromEntries(split.records.map(row => [row.path, {
    ...row.after, _svReadRevision: (row.before?._svReadRevision || 0) + 1, _svReadOperation: 'fixture_op_one'
  }]));
  const splitDb = fixture(entries), child = entries[LIST + 'A'];
  const input = { listKey: 'A', expectedHash: F.sourceDigest(child), sourceOperation: 'fixture_op_one', sourceRevision: 5 };
  splitDb.values.set(LIST + 'joint/_svReadRevision', 5);
  splitDb.values.set(LIST + 'joint/_svReadOperation', 'fixture_op_one');
  const result = await splitDb.plan('materialize-split', input);
  a.deepEqual(result.records.map(record => record.path), [LIST + 'A']);
  a.equal(result.records[0].after.splitBase, undefined);
  a.ok(result.preconditions.some(row => row.path === Graph.recordPath(LIST + 'joint') + '/sourceHash'));
  a.deepEqual(splitDb.queried, []);
  await a.rejects(splitDb.plan('materialize-split', { ...input, sourceRevision: 4 }), { statusCode: 409 });
  const foreign=structuredClone(entries);foreign[LIST+'joint'].simuladorParaguay.rows[0].unexpectedMetadata={private:true};const foreignDb=fixture(foreign);foreignDb.values.set(LIST+'joint/_svReadRevision',5);foreignDb.values.set(LIST+'joint/_svReadOperation','fixture_op_one');await a.rejects(foreignDb.plan('materialize-split',input),{code:'SV_PURCHASE_SIMULATOR_DTO',statusCode:409});
  splitDb.values.set(Graph.recordPath(LIST + 'joint') + '/sourceHash', '0'.repeat(64));
  await a.rejects(splitDb.plan('materialize-split', input), { statusCode: 409 });
});

test('protectOrigin rechecks existing child pointers before a different planner mutates the parent', async () => {
  const initial = splitRows(), db = fixture(initial);
  const split = await db.plan('joint-split', { listKey: 'joint', expectedHash: F.sourceDigest(initial[LIST + 'joint']) });
  const parent = split.records[0].after;
  const pointers = { [LIST + 'joint']: parent };
  let finish;
  const scope = { get: async path => pointers[path] ?? null, beforeCommit: hook => { finish = hook; } };
  await Input.protectOrigin({ recordKey: 'joint', scope });
  a.equal(typeof finish, 'function');
  pointers[LIST + 'A/splitBase'] = split.records[1].after.splitBase;
  await a.rejects(finish({ readFresh: scope.get }), { code: 'SV_PURCHASE_SPLIT_BASE_IN_USE' });
  await a.rejects(Input.protectOrigin({ recordKey: 'joint', scope }), { code: 'SV_PURCHASE_SPLIT_BASE_IN_USE' });
});

test('order journal derives the original receipt ID only from the stored record and fails closed on missing markers', async () => {
  const historic = 'r_1796459999000_qa', ts = stamp - 500;
  const item = { productoKey: 'P', codigo: 'SKU', cantidadOrdenada: 2, costoUnitario: 9 };
  const order = { estado: 'enviada', items: [item], recepcionPendiente: {
    id: historic, ts, fecha: '2026-12-05', usuario: 'Previo', movements: [{ index: 0, item: { ...item },
      qty: 2, proveedor: 'Proveedor', proveedorKey: 'provider', costoUnitarioReal: 12 }]
  } };
  const db = fixture({ [ORDER + 'oc']: order, [INV + 'P']: { operaciones: { [historic]: ts } } });
  const marker = INV + 'P/operaciones/' + historic;
  db.values.set(marker, ts);
  const input = { target: 'order', key: 'oc', expectedHash: F.sourceDigest(order) };
  const result = await db.plan('recover-journal', input);
  a.deepEqual(result.records.map(record => record.path), [ORDER + 'oc']);
  a.equal(result.records[0].after.recepciones[0].id, historic);
  a.ok(result.preconditions.some(row => row.path === marker));
  await a.rejects(db.plan('recover-journal', { ...input, operationId: 'from_browser' }), { statusCode: 409 });
  db.values.set(marker, null);
  await a.rejects(db.plan('recover-journal', input), { statusCode: 409 });
});

for (const joint of [false, true]) {
  test('recovers final generation acknowledgement for ' + (joint ? 'joint sources' : 'stock extras'), async () => {
    const listKey = 'list0', orderKey = 'plan_list_supplier', receipts = {
      ['compra_' + orderKey]: stamp - 3,
      ...(joint ? { existente_plan_list0_B: stamp - 4 } : {})
    };
    const planned = { fbKey: orderKey, estado: 'borrador', numero: 'OC-F', generacionPendiente: true,
      listaMaterialesId: listKey, origen: joint ? 'venta' : 'extra_stock', ventaFbKey: joint ? 'saleA' : '',
      ...(joint ? { listaOrigenId: 'A' } : {}), items: [{ productoKey: 'P', cantidadOrdenada: 2 }] };
    const actual = { ...planned, generacionPendiente: false };
    const journal = { fecha: stamp - 10, estado: 'pendiente', ordenes: [planned] };
    const list = { origen: joint ? 'conjunta' : 'stock_paraguay', estado: 'ordenada', ordenesIds: [orderKey],
      compraConfirmacion: journal, ...(joint ? {
        sources: [{ listId: 'A', ventaFbKey: 'saleA' }, { listId: 'B', ventaFbKey: 'saleB' }],
        simuladorParaguay: { rows: [{ sourceListId: 'B', productKey: 'P', existing: 1 }] }
      } : {}) };
    const entries = { [LIST + listKey]: list, [ORDER + orderKey]: actual, [INV + 'P']: { operaciones: receipts } };
    if (joint) Object.assign(entries, {
      [LIST + 'A']: { compraConjuntaId: listKey, ventaFbKey: 'saleA', estado: 'ordenada', ordenesIds: [orderKey] },
      [LIST + 'B']: { compraConjuntaId: listKey, ventaFbKey: 'saleB', estado: 'cerrada' },
      'sisventas/ventas/saleA': { listaMaterialesId: 'A', compraEstado: 'ordenada', ordenesCompraIds: [orderKey] },
      'sisventas/ventas/saleB': { listaMaterialesId: 'B', compraEstado: 'stock_reservado' }
    });
    const db = fixture(entries, { [listKey]: { [orderKey]: actual } });
    for (const [marker, value] of Object.entries(receipts)) db.values.set(INV + 'P/operaciones/' + marker, value);
    const input = { target: 'list', key: listKey, expectedHash: F.sourceDigest(list) };
    const plan = await db.plan('recover-journal', input);
    a.deepEqual(plan.records.map(r => r.path), [LIST + listKey]);
    a.equal(plan.records[0].after.compraConfirmacion.estado, 'completa');
    a.deepEqual(db.queried, [listKey]);
    db.values.delete(INV + 'P/operaciones/compra_' + orderKey);
    await a.rejects(db.plan('recover-journal', input), { statusCode: 409 });
  });
}

test('single exterior cancellation recovers only preparation rows proved by an already changed sale', async () => {
  const ts = stamp - 5, id = 'list0', operation = id + '-' + ts, actor = 'Operador previo';
  const old = { productoKey: 'P', codigo: 'SKU', linea: 0, cantidadNecesaria: 2, costoUnitario: 30 };
  const sold = { productoKey: 'P', cod: 'SKU', qty: 2, origenCompra: 'Local', monedaCompra: 'ARS', cotizacionCompra: 1,
    proveedorCompraKey: 'pv', proveedorCompra: 'Proveedor', costoUnitarioCompra: 14 };
  const next = { ...old, proveedorKey: 'pv', proveedor: 'Proveedor', costoUnitario: 14, origenVentaItem: sold };
  const past = { simulador: null, fecha: ts, usuario: actor };
  const audit = [{ fecha: '05/12/2026', ts, usuario: actor,
    accion: 'Preparación exterior eliminada; productos devueltos a proveedores locales' }];
  const saleChanges = { items: [sold], costoTotal: 28, margenPct: 10, audit };
  const sale = { ...saleChanges, listaMaterialesId: id, cancelacionExteriorAplicada: operation };
  const list = { estado: 'preparacion', ventaFbKey: 'sale0', items: [old],
    cancelacionExteriorPendiente: { id: operation, stamp: ts, actor, steps: [
      { path: 'sisventas/ventas/sale0', changes: saleChanges },
      { path: LIST + id, baseline: { items: [old], estado: 'preparacion', audit: null, exteriorCanceladoEn: null,
        preparacionExteriorEliminada: null }, changes: { items: [next], estado: 'cancelada', audit, exteriorCanceladoEn: ts,
        preparacionExteriorEliminada: past } }
    ] } };
  const db = fixture({ [LIST + id]: list, 'sisventas/ventas/sale0': sale });
  const input = { target: 'list', key: id, expectedHash: F.sourceDigest(list) };
  const { records, preconditions } = await db.plan('recover-journal', input);
  a.deepEqual(records.map(r => r.path), [LIST + id]);
  a.deepEqual(records[0].after.items, [next]);
  a.ok(preconditions.some(row => row.path === Graph.recordPath('sisventas/ventas/sale0') + '/sourceHash'));
  const changed = structuredClone(list);
  changed.cancelacionExteriorPendiente.steps[1].changes.items[0].cantidadNecesaria = 200;
  const reject = fixture({ [LIST + id]: changed, 'sisventas/ventas/sale0': sale });
  await a.rejects(reject.plan('recover-journal', { ...input, expectedHash: F.sourceDigest(changed) }), { statusCode: 409 });
});

test('separar una compra conjunta aún sin simulación acepta la omisión de filas de RTDB', async () => {
  const initial = splitRows();
  const joint = initial[LIST + 'joint'];
  joint.simuladorParaguay = { version: 5, parameters: { usd: 1000 }, complete: false };
  const db = fixture(initial);
  const result = await db.plan('joint-split', { listKey: 'joint', expectedHash: F.sourceDigest(joint) });
  a.deepEqual(result.records.map(entry => entry.path), [LIST+'joint', LIST+'A', LIST+'B']);
  a.deepEqual(result.records[0].after.simuladorParaguay, joint.simuladorParaguay);
  a.equal(result.records[0].after.estado, 'cancelada');
  for (const record of result.records.slice(1)) {
    a.equal(record.after.compraConjuntaId, undefined);
    a.equal(record.after.splitBase.operationId, 'fixture_op_one');
  }
});

test('separar sigue rechazando filas presentes que no son una lista válida', async () => {
  for (const rows of [null, { 0: { sourceListId: 'A' } }, [null], [{ sourceListId: 'otra' }]]) {
    const initial = splitRows(), joint = initial[LIST + 'joint'];
    joint.simuladorParaguay.rows = rows;
    await a.rejects(fixture(initial).plan('joint-split',
      { listKey: 'joint', expectedHash: F.sourceDigest(joint) }), { code: 'SV_PURCHASE_SPLIT_REVIEW' });
  }
});
