'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const P = require('../cloud-functions/product-picker-index/projector');
const M = require('../cloud-functions/product-picker-index/product-picker-search-model');
const { bootstrapPage } = require('../cloud-functions/product-picker-index/bootstrap');
const { subtree, compose } = require('../scripts/lib/product-picker-projector-rules.cjs');
const Transport = require('../cloud-functions/product-picker-index/store');
const { lane, publicRow } = require('../cloud-functions/product-picker-index/lanes');

const product = name => ({ activo: true, codigo: 'F-1', nombre: name, unidad: 'Unidad', ventaARS: 139 });
const config = () => ({ schema: 1, generation: 'gen_fiction', modelHash: P.MODEL_HASH, ready: false });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
function fixture(key = 'fiction') {
  let clock = 1000, source = product('Cámara de la generación anterior'), lose = false;
  const values = new Map(), commits = [];
  const path = name => P.ROOT + '/' + name + '/' + key;
  const get = name => structuredClone(values.get(path(name)) ?? null);
  const backing = {
    readConfig: async () => config(),
    readLock: async () => ({ value: get('locks'), etag: M.digest(get('locks')) }),
    readProjection: async () => get('projections'),
    readRow: async () => get('rows'), readProduct: async () => structuredClone(source),
    async acquire(key, etag, lease) {
      if (etag !== M.digest(get('locks'))) return false;
      values.set(path('locks'), lease);
      return true;
    },
    async commit(key, lease, patch) {
      const lock = get('locks');
      if (lock.phase !== 'leased' || clock >= lock.leaseUntil || lock.fence !== lease.fence || lock.operationId !== lease.operationId) throw Error('FENCE');
      for (const [target, value] of Object.entries(patch)) {
        if (value === null) values.delete(target);
        else values.set(target, structuredClone(value));
      }
      commits.push(structuredClone(patch));
      if (lose) { lose = false; throw Error('ACK perdido'); }
    }
  };
  const store = { ...backing };
  const projector = P.create({ store, now: () => clock });
  return { projector, backing, store, values, commits, key, get, change: value => { source = value; },
    expire: () => { clock += 31000; }, lose: () => { lose = true; } };
}

test('events are signals; price-only rewrite and late replay do not alter search rows or postings', async () => {
  const f = fixture();
  const run = eventId => f.projector.project({ productKey: f.key, eventId });
  assert.equal((await run('initial')).status, 'indexed');
  assert.equal((await run('initial')).replayed, true);
  const row = f.get('rows');
  const alias = P.ROOT + '/identities/' + M.digest('codigo:F-1') + '/' + f.key;
  assert.equal(f.values.get(alias), true);
  f.change({ ...product(row.name), ventaARS: 129 });
  const price = await run('price');
  assert.deepEqual([price.changed, price.paths], [false, 1]);
  assert.deepEqual(f.get('rows'), row);
  assert.equal(f.values.get(alias), true);
  assert.equal(Object.hasOwn(f.commits.at(-1), alias), false);
  f.change(product('Cámara nueva'));
  await run('rename');
  assert.equal(f.get('rows').name, 'Cámara nueva');
  assert.equal((await run('initial')).changed, false);
  assert.equal(f.get('rows').name, 'Cámara nueva');
});

test('identity groups use canonical original aliases, move atomically, and survive inactive records', async () => {
  const f = fixture();
  const run = eventId => f.projector.project({ productKey: f.key, eventId });
  const at = value => P.ROOT + '/identities/' + M.digest(value) + '/' + f.key;
  f.change({ ...product('Ficción'), codigo: '  aBc  ' });
  await run('insert');
  assert.equal(f.values.get(at('codigo:ABC')), true);
  f.change({ ...product('Ficción'), codigo: '', idProducto: 'old-42', activo: false });
  await run('id-change');
  assert.equal(f.commits.at(-1)[at('codigo:ABC')], null);
  assert.equal(f.commits.at(-1)[at('id:old-42')], true);
  assert.equal(f.get('rows'), null);
  f.change(null);
  await run('physical-deletion');
  assert.equal(f.values.has(at('id:old-42')), false);
  assert.equal(f.get('projections').identityHash, undefined);
});

test('a source alias change between point reads blocks the old group even with no visible row change', async () => {
  const f = fixture();
  const run = eventId => f.projector.project({ productKey: f.key, eventId });
  f.change({ ...product('Ficha inactiva'), codigo: '', id: 'old', activo: false });
  await run('baseline');
  f.change({ ...product('Ficha inactiva'), codigo: '', id: 'pending', activo: false });
  let reads = 0;
  f.store.readProduct = async () => {
    const current = await f.backing.readProduct();
    return ++reads === 1 ? current : { ...current, id: 'new' };
  };
  await assert.rejects(run('raced'), { code: 'SV_PRODUCT_PICKER_PROJECTOR_RETRY' });
  assert.equal(f.commits.length, 1);
  assert.equal(f.get('projections').identityHash, M.digest('id:old'));
});

test('unindexable product removes previously trusted grams; deletion and recreation keep monotonic state', async () => {
  const f = fixture();
  const run = eventId => f.projector.project({ productKey: f.key, eventId });
  await run('add');
  assert.ok(Array.from(f.values.keys()).some(path => path.includes('/grams/')));
  f.change({ ...product('Indizado'), descripcion: 'A'.repeat(17000) });
  assert.equal((await run('bad')).status, 'review');
  assert.equal(f.get('rows'), null);
  assert.equal(Array.from(f.values.keys()).some(path => path.includes('/grams/')), false);
  f.change(null);
  await run('delete');
  assert.equal(f.get('projections').status, 'absent');
  assert.equal(f.get('locks').fence, 3);
  f.change(product('Recreado'));
  await run('recreate');
  await run('delete');
  assert.equal(f.get('rows').name, 'Recreado');
  assert.equal(f.get('locks').fence, 5);
});

test('canonical disabled variants remove rows and grams even with oversized descriptions', async () => {
  for (const variant of [{ activo: 'FALSE' }, { activo: 0 }, { estado: ' Inactivo ' }]) {
    const f = fixture();
    await f.projector.project({ productKey: f.key, eventId: 'enabled' });
    f.change({ ...product('Ficción'), descripcion: 'A'.repeat(17000), ...variant });
    assert.equal((await f.projector.project({ productKey: f.key, eventId: 'disabled' })).status, 'absent');
    assert.equal(f.get('rows'), null);
    assert.equal(Array.from(f.values.keys()).some(path => path.includes('/grams/')), false);
  }
});

test('late worker denied as a full operation and a lost acknowledgement is recovered from exact terminal', async () => {
  const f = fixture(), entered = deferred(), proceed = deferred();
  f.store.commit = async (...args) => {
    if (args[1].fence === 1) { entered.resolve(); await proceed.promise; }
    return f.backing.commit(...args);
  };
  const taskA = f.projector.project({ productKey: f.key, eventId: 'worker-a' });
  await entered.promise;
  f.expire();
  f.change(product('Recreado por B'));
  f.lose();
  const result = await f.projector.project({ productKey: f.key, eventId: 'worker-b' });
  assert.equal(result.status, 'indexed');
  const after = structuredClone(Array.from(f.values.entries()));
  proceed.resolve();
  await assert.rejects(taskA, /FENCE/);
  assert.deepEqual(Array.from(f.values.entries()), after);
  assert.equal(f.commits.length, 1);
  assert.equal(f.get('locks').fence, 2);
});

test('bootstrap gives the operator a finite checkpoint and never changes readiness', async () => {
  const f = fixture();
  f.store.listPage = async cursor => {
    assert.equal(cursor, null);
    return { keys: [f.key], next: null, responseBytes: 74 };
  };
  const input = { projector: f.projector, store: f.store, generation: 'gen_fiction', pass: 'first' };
  assert.deepEqual([ (await bootstrapPage(input)).indexed, (await bootstrapPage(input)).replayed ], [1, 1]);
  const attempts = f.commits.length;
  await assert.rejects(bootstrapPage({ ...input, generation: 'different' }), /no está en preparación/);
  assert.equal(f.commits.length, attempts);
  assert.equal((await f.store.readConfig()).ready, false);
});

test('publisher composes overrides and refuses unrelated paths before making requests', async () => {
  const requests = [];
  const store = Transport.create({
    databaseURL: 'http://127.0.0.1:9102/?ns=demo-projection', accessToken: async () => 'fictitious-token',
    async fetchImpl(url, options) { requests.push({ url, options }); return options.method !== 'PATCH' ?
      new Response('null', { headers: { etag: '"fixture"' } }) : new Response(null, { status: 204 }); }
  });
  const lock = { generation: 'generation', fence: 2, operationId: 'a'.repeat(64) };
  await store.readProduct('fixture');
  const identity = JSON.parse(requests[0].url.searchParams.get('auth_variable_override'));
  assert.deepEqual(identity, Transport.scope('source', 'fixture'));
  assert.equal(requests[0].options.redirect, 'error');
  await assert.rejects(store.commit('fixture', lock, { 'sisventas/productos/fixture': null }), /Destino/);
  assert.equal(requests.length, 1);
  await assert.rejects(store.acquire('fixture', ' * ', lock), /ETag/);
  assert.equal(requests.length, 1);
  assert.equal(await store.acquire('fixture', '"fixture"', lock), true);
  assert.equal(requests[1].url.searchParams.get('print'), null);
  assert.equal(requests[1].options.headers['if-match'], '"fixture"');
  await store.commit('fixture', lock, { [P.ROOT + '/locks/fixture']: {} });
  assert.equal(requests[2].url.searchParams.get('print'), 'silent');
  assert.deepEqual(JSON.parse(requests[2].url.searchParams.get('auth_variable_override')), Transport.scope('commit', 'fixture', lock));
  assert.deepEqual(JSON.parse(requests[2].options.body), { 'locks/fixture': {} });
});

test('transport caps streamed bodies without trusting a missing Content-Length', async () => {
  let cancelled = false;
  const store = Transport.create({ databaseURL: 'http://127.0.0.1:9102/?ns=demo-projection',
    accessToken: async () => 'fixture', fetchImpl: async () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(Transport.MAX_RESPONSE.config + 1)); },
      cancel() { cancelled = true; }
    }))
  });
  await assert.rejects(store.readConfig(), { code: 'SV_PRODUCT_PICKER_DATA_BUDGET' });
  assert.equal(cancelled, true);
});

test('one deadline covers credentials and streaming, and expiry prevents further requests', async () => {
  const never = new Promise(() => {});
  const keepAlive = setTimeout(() => {}, 1000);
  let fetchCalls = 0, cancelled = false;
  try {
    const setup = { databaseURL: 'http://127.0.0.1:9102/?ns=demo-projection', timeoutMs: 100 };
    const auth = Transport.create({ ...setup, accessToken: () => never, async fetchImpl() { fetchCalls++; } });
    await assert.rejects(auth.readConfig(), { code: 'SV_PRODUCT_PICKER_PROJECTOR_IO' });
    assert.equal(fetchCalls, 0);
    const body = Transport.create({ ...setup, accessToken: async () => 'fixture', fetchImpl: async () => new Response(new ReadableStream({
      pull: () => never, cancel() { cancelled = true; }
    })) });
    await assert.rejects(body.readConfig(), { code: 'SV_PRODUCT_PICKER_PROJECTOR_IO' });
    assert.equal(cancelled, true);
  } finally { clearTimeout(keepAlive); }
});

test('Rules composition preserves existing authority and declines to overwrite an existing namespace', () => {
  const base = { rules: { '.read': false, '.write': false, sv_catalogo_publico: { '$entry': { '.read': true } }, sisventas: { productos: {
    '.read': 'auth != null', '$k': { '.write': 'auth != null' }
  } } } };
  const result = compose(base);
  assert.deepEqual(result.rules.sv_product_picker_search, subtree());
  assert.deepEqual(result.rules.sv_product_picker_public_search, subtree('public'));
  assert.equal(result.rules.sisventas.productos.$k['.write'], 'auth != null');
  assert.match(result.rules.sisventas.productos['.read'], /auth != null/);
  assert.throws(() => compose(result), /Base de Rules/);
  assert.equal(base.rules.sv_product_picker_search, undefined);
});

test('public search uses the published identity and exposes no private supplier or price even in postings', () => {
  const master = { ...product('Nombre interno Saturno'), categoria: 'COMPRAS PARAGUAY', marca: 'Marcaprivada', descripcion: 'Costo interno reservado',
    proveedores: [{ nombre: 'Proveedor reservado', url: 'https://reserved.invalid/', precio: 20 }], garantiaConfig: { estado: 'si' } };
  const entry = { nombre: 'Híkvision publicado', marca: 'Vista pública', descripcion: 'Exterior 305 metros', precioUSD: 139, precioCosto: 77 };
  const row = publicRow('public-fiction', { master, entry });
  const privateOnly = { ...master, codigo: '', id: 'secret-id' };
  assert.equal(P.classify('public-fiction', privateOnly).identityHash, M.digest('id:secret-id'));
  assert.equal(P.classify('public-fiction', { master: privateOnly, entry }, 'public').identityHash, M.digest('key:public-fiction'));
  assert.equal(lane('public').root, 'sv_product_picker_public_search/v1');
  assert.notEqual(lane('public').modelHash, lane().modelHash);
  assert.equal(M.matches(row, M.query('vision publicado')), true);
  assert.equal(M.matches(row, M.query('exterior metros'), { field: 'descripcion' }), true);
  assert.equal(M.matches(row, M.query('proveedor reservado'), { field: 'todo' }), false);
  assert.doesNotMatch(JSON.stringify(row), /saturno|privada|reservado|139|garantia|precio/i);
  const grams = M.grams(row);
  assert.ok(grams.includes(M.query('vision publicado').gram));
  assert.equal(grams.includes(M.query('saturno').gram), false);
  assert.equal(publicRow('public-fiction', { master: { ...master, catalogoVisible: false }, entry }), null);
  assert.equal(publicRow('public-fiction', { master, entry: { ...entry, precioUSD: 0 } }), null);
  assert.equal(publicRow('public-fiction', { master: null, entry }), null);
});

test('public boot scans only public source and REST publisher refuses writes into the internal lane', async () => {
  const requests = [];
  const store = Transport.create({ laneId: 'public', databaseURL: 'http://127.0.0.1:9102/?ns=demo-projection',
    accessToken: async () => 'fixture', async fetchImpl(url) { requests.push(url); return new Response('{}'); }
  });
  await store.listPage();
  await store.readProduct('fixture');
  await store.readPublicProduct('fixture');
  assert.deepEqual(requests.map(url => [url.pathname, JSON.parse(url.searchParams.get('auth_variable_override')).token.lane]), [
    ['/sv_catalogo_publico.json','public'], ['/sisventas/productos/fixture.json','public'], ['/sv_catalogo_publico/fixture.json','public']
  ]);
  await assert.rejects(store.commit('fixture', {}, { [P.ROOT + '/locks/fixture']: null }), /Destino/);
  assert.equal(requests.length, 3);
});
