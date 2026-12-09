'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Projector = require('../cloud-functions/product-picker-index/projector');
const Store = require('../cloud-functions/product-picker-index/store');
const M = require('../cloud-functions/product-picker-index/product-picker-search-model');
const { lane, PUBLIC_CATALOG } = require('../cloud-functions/product-picker-index/lanes');
const { composeClientReads } = require('../scripts/lib/product-picker-client-read-rules.cjs');
const H = require(process.env.SV_PRODUCT_PICKER_NATIVE_HELPER);
const out = process.env.SV_PRODUCT_PICKER_NATIVE_OUT;
assert.ok(path.isAbsolute(out));
fs.mkdirSync(out, { recursive: true });
const rulesBase = path.join(out, 'rules.private.json');
const internalSource = "auth != null && root.child('sv_chat_roles').child(auth.uid).child('activo').val() === true" +
  " && root.child('sv_chat_roles').child(auth.uid).child('rol').val() === 'tecnico'" +
  " && root.child('sv_permisos/tecnico/indiceModulos/productos').val() === true";
fs.writeFileSync(rulesBase, JSON.stringify(composeClientReads({ rules: { '.read': false, '.write': false,
  sisventas: { productos: { '.read': internalSource, '$product': { '.read': false, '.write': false } } },
  sv_catalogo_publico: { '$entry': { '.read': false, '.write': false } } } })));

test('native scoped writer fences stale workers and rejects incomplete and cross-product updates', { timeout: 145000 }, async () => {
  const runtime = { ...H.prerequisites(), rulesBase, rulesSetupTimeoutMs: 120000 };
  const ns = 'sv_product_picker_search';
  const pub = lane('public');
  const publicConfig = { schema: 1, generation: 'gen-publica-ficticia', modelHash: pub.modelHash, ready: false };
  const model = { schema: 1, generation: 'gen-ficticia', modelHash: Projector.MODEL_HASH, ready: false };
  const a = 'fixture-a', b = 'fixture-b';
  const item = name => ({ codigo: 'F-1', nombre: name, activo: true, unidad: 'Unidad', ventaARS: 139 });
  const h = await H.create({ sourceRoot: path.dirname(process.env.SV_PRODUCT_PICKER_NATIVE_HELPER), runtime, exactRules: true,
    state: { sisventas: { productos: { [a]: { ...item('Cámara primera'), categoria: 'COMPRAS PARAGUAY' }, [b]: item('Otro producto') } }, [ns]: { v1: { config: model } },
      sv_product_picker_public_search: { v1: { config: publicConfig } },
      sv_chat_roles: { intranet: { activo: true, rol: 'tecnico' }, distributor: { activo: true, rol: 'distribuidora' },
        inactive: { activo: false, rol: 'tecnico' }, noConfig: { activo: true, rol: 'vendedor' }, purchaser: { activo: true, rol: 'compras_paraguay' },
        unrelated: { activo: true, rol: 'otra' }, customDoc: { activo: true, rol: 'doc' }, customList: { activo: true, rol: 'list' } },
      sv_access_resets: { intranet: { version: 8 }, purchaser: { version: 5 } },
      sv_permisos: {
        tecnico: { indiceVersion: 2, indiceRevision: 1, indiceModulos: { productos: true } },
        doc: { distribuidora: true, acciones: { distribuidora: { comprobantes: true } } },
        list: { distribuidora: true, indiceVersion: 2, indiceRevision: 1, indiceModulos: { distribuidora: true } },
      },
      sv_distribuidora_permisos: { comprobantes: true },
      [PUBLIC_CATALOG]: { [a]: { nombre: 'Nombre publicado distinto', marca: 'Marca pública', descripcion: 'Cámara distribuida', precioUSD: 139 }, orphan: { nombre: 'Huérfano', precioUSD: 129 } } } });
  const root = Projector.ROOT;
  const originalAlias = M.digest('codigo:F-1');
  const renamedAlias = M.digest('codigo:F-2');
  const aliasPath = 'identities/' + originalAlias + '/' + a;
  const databaseURL = h.base + '/?ns=' + h.ns;
  const outcomes = [];
  const writes = [];
  assert.equal(new URL(databaseURL).hostname, '127.0.0.1');
  assert.match(h.ns, /^demo-/);
  const observed = { databaseURL, accessToken: async () => 'owner', async fetchImpl(url, options) {
    const response = await fetch(url, options);
    if (options.method !== 'GET') writes.push({ method: options.method, status: response.status, silent: url.searchParams.get('print') === 'silent' });
    return response;
  } };
  const store = Store.create(observed);
  const publicStore = Store.create({ ...observed, laneId: 'public' });
  const projector = Projector.create({ store });
  const publicProjector = Projector.create({ store: publicStore, laneId: 'public' });
  const write = async (target, value) => {
    const response = await h.request(target, 'PUT', value);
    assert.equal(response.status, 200);
    await response.body?.cancel();
  };
  const writeSource = (key, value) => write('sisventas/productos/' + key, value);
  const raw = () => h.get();
  const request = async (identity, target, method, body, query = {}) => {
    const url = new URL(h.base + '/' + target + '.json?ns=' + h.ns);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, JSON.stringify(value));
    if (identity) url.searchParams.set('auth_variable_override', JSON.stringify(identity));
    const response = await fetch(url, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000) });
    await response.body?.cancel();
    return response.status;
  };
  const denyIsolated = async (label, action) => {
    const before = await raw();
    const status = await action();
    assert.equal(status, 401, label);
    assert.deepEqual(await raw(), before, label);
    outcomes.push({ scenario: label, status, unchanged: true });
  };
  try {
    assert.equal((await store.readProduct(a)).nombre, 'Cámara primera');
    assert.deepEqual((await store.listPage()).keys, [a,b]);
    await denyIsolated('phase bans collection read without bound', () => request(Store.scope('bootstrap'), Projector.SOURCE, 'GET'));
    await denyIsolated('point secret scope cannot read another SKU', () => request(Store.scope('source', a), Projector.SOURCE + '/' + b, 'GET'));
    assert.equal((await projector.project({ productKey: a, eventId: 'first' })).status, 'indexed');
    assert.equal((await projector.project({ productKey: a, eventId: 'first' })).replayed, true);
    assert.equal((await raw())[ns].v1.identities[originalAlias][a], true);
    const currentUser = { uid: 'intranet', token: { svAccessVersion: 8 } };
    const distributor = { uid: 'distributor', token: {} };
    const sdkQuery = limitToFirst => ({ orderBy: '$key', limitToFirst });
    const read = (viewer, key, query) => request(viewer, key, 'GET', undefined, query);
    assert.equal(await read(currentUser, root + '/config'), 200);
    assert.equal(await read(currentUser, root + '/rows/' + a), 200);
    assert.equal(await read(currentUser, root + '/rows', sdkQuery(25)), 200);
    assert.equal(await read(currentUser, root + '/grams/616263', sdkQuery(52)), 200);
    assert.equal(await read(currentUser, root + '/identities/' + originalAlias, sdkQuery(3)), 200);
    for (const [name, target, query] of [
      ['root', root], ['unbounded rows', root + '/rows'], ['oversized rows', root + '/rows', sdkQuery(26)],
      ['whole grams', root + '/grams', sdkQuery(50)], ['oversized gram', root + '/grams/616263', sdkQuery(53)],
      ['identity root', root + '/identities', sdkQuery(3)],
      ['oversized identity', root + '/identities/' + originalAlias, sdkQuery(4)],
      ['technical state', root + '/projections/' + a],
    ]) await denyIsolated('direct read rejects ' + name, () => read(currentUser, target, query));
    await denyIsolated('revoked reset version', () => read({ uid: 'intranet', token: { svAccessVersion: 7 } }, root + '/rows/' + a));
    await denyIsolated('legacy role without configured permissions', () => read({ uid: 'noConfig', token: {} }, root + '/rows/' + a));
    await denyIsolated('disabled account', () => read({ uid: 'inactive', token: {} }, root + '/rows/' + a));
    await denyIsolated('public customer cannot read private index', () => read(distributor, root + '/rows/' + a));
    assert.equal(await read(distributor, pub.root + '/rows', sdkQuery(25)), 200);
    const purchaser = { uid: 'purchaser', token: { svAccessVersion: 5 } };
    assert.equal(await read(distributor, Projector.SOURCE + '/' + a), 200);
    assert.equal(await read(purchaser, Projector.SOURCE + '/' + a), 200);
    assert.equal(await read(purchaser, pub.root + '/rows', sdkQuery(25)), 200);
    assert.equal(await read({ uid: 'customDoc', token: {} }, pub.root + '/rows', sdkQuery(25)), 200);
    assert.equal(await read({ uid: 'customList', token: {} }, pub.root + '/rows', sdkQuery(25)), 200);
    await denyIsolated('Paraguay point read cannot select another category', () => read(purchaser, Projector.SOURCE + '/' + b));
    await denyIsolated('Paraguay point read requires reset version', () => read({ uid: 'purchaser', token: {} }, Projector.SOURCE + '/' + a));
    await denyIsolated('unrelated role has no Paraguay point read', () => read({ uid: 'unrelated', token: {} }, Projector.SOURCE + '/' + a));
    await denyIsolated('custom documents read does not grant master point read', () => read({ uid: 'customDoc', token: {} }, Projector.SOURCE + '/' + a));
    await denyIsolated('internal policy does not imply public lane access', () => read(currentUser, pub.root + '/rows', sdkQuery(25)));
    const first = (await store.readLock(a)).value;
    const start = {
      schema: 1, phase: 'leased', generation: model.generation, operationId: 'a'.repeat(64), fence: first.fence + 1, leaseUntil: Date.now() + 700
    };
    assert.equal(await store.acquire(a, (await store.readLock(a)).etag, start), true);
    const claimant = Store.scope('commit', a, start);
    await denyIsolated('partial patch without terminal lock', () => request(claimant, root, 'PATCH', { ['rows/' + a]: null }));
    await new Promise(resolve => setTimeout(resolve, Math.max(0, start.leaseUntil - Date.now()) + 80));
    await writeSource(a, item('Cámara actualizada'));
    assert.equal((await projector.project({ productKey: a, eventId: 'current' })).status, 'indexed');
    const posting = 'grams/616263/' + a;
    await denyIsolated('expired old lease cannot overwrite new index', () => request(claimant, root, 'PATCH', {
      ['locks/' + a]: { ...start, phase: 'committed', status: 'absent' }, ['rows/' + a]: null,
      ['projections/' + a]: { schema: 1, status: 'absent' }, [posting]: null, [aliasPath]: null
    }));
    const current = (await store.readLock(a)).value;
    const next = { ...current, phase: 'leased', fence: current.fence + 1, operationId: 'b'.repeat(64), leaseUntil: Date.now() + 1800 };
    delete next.status;
    assert.equal(await store.acquire(a, (await store.readLock(a)).etag, next), true);
    const worker = Store.scope('commit', a, next);
    await denyIsolated('live lease cannot write another SKU', () => request(worker, root, 'PATCH', {
      ['locks/' + a]: { ...next, phase: 'committed', status: 'indexed' }, ['rows/' + b]: { schema: 1 }
    }));
    await denyIsolated('posting must agree with protected gramset', () => request(worker, root, 'PATCH', {
      ['locks/' + a]: { ...next, phase: 'committed', status: 'indexed' }, [posting]: true
    }));
    const brandNewPath = 'identities/' + renamedAlias + '/' + a;
    const terminal = { ...next, phase: 'committed', status: 'indexed' };
    const newProjection = { ...await store.readProjection(a), identityHash: renamedAlias };
    await denyIsolated('active lease cannot write an unrelated alias bucket', () => request(worker, root, 'PATCH', {
      ['locks/' + a]: terminal, [brandNewPath]: true
    }));
    await denyIsolated('active lease cannot change identity without adding new membership', () => request(worker, root, 'PATCH', {
      ['locks/' + a]: terminal, ['projections/' + a]: newProjection, [aliasPath]: null
    }));
    await denyIsolated('active lease cannot leave old membership behind', () => request(worker, root, 'PATCH', {
      ['locks/' + a]: terminal, ['projections/' + a]: newProjection, [brandNewPath]: true
    }));
    await store.commit(a, next, { [root + '/locks/' + a]: { ...next, phase: 'committed', status: 'indexed' } });
    assert.equal((await store.readLock(a)).value.operationId, next.operationId);
    assert.equal((await store.readLock(a)).value.phase, 'committed');
    outcomes.push({ scenario: 'same live scope and lease accepts a congruent terminal', status: 'passed' });
    await writeSource(a, { ...item('Cámara actualizada'), ventaARS: 129 });
    const noOp = await projector.project({ productKey: a, eventId: 'price-only' });
    assert.deepEqual([noOp.changed, noOp.paths], [false, 1]);
    assert.equal((await raw())[ns].v1.identities[originalAlias][a], true);
    await writeSource(a, { ...item('Cámara actualizada'), codigo: ' F-2 ' });
    await projector.project({ productKey: a, eventId: 'alias-change' });
    const identities = (await raw())[ns].v1.identities;
    assert.equal(identities[originalAlias], undefined);
    assert.equal(identities[renamedAlias][a], true);
    await writeSource(a, null);
    assert.equal((await projector.project({ productKey: a, eventId: 'delete' })).status, 'absent');
    assert.deepEqual(await store.readProjection(a), { schema: 1, status: 'absent' });
    assert.equal(await store.readRow(a), null);
    assert.equal((await raw())[ns].v1.identities, undefined);
    const tombstone = (await store.readLock(a)).value;
    await writeSource(a, item('Cámara recreada'));
    assert.equal((await projector.project({ productKey: a, eventId: 'recreate' })).status, 'indexed');
    assert.equal((await projector.project({ productKey: a, eventId: 'delete' })).changed, false);
    assert.equal((await store.readRow(a)).name, 'Cámara recreada');
    assert.ok((await store.readLock(a)).value.fence > tombstone.fence);
    assert.equal((await store.readProduct(b)).nombre, 'Otro producto');
    assert.equal(await store.readRow(b), null);
    assert.deepEqual((await publicStore.listPage()).keys, [a,'orphan']);
    await denyIsolated('public worker cannot list internal originals', () => request(
      Store.scope('bootstrap', undefined, undefined, 'public'), Projector.SOURCE, 'GET'));
    await denyIsolated('public worker cannot point-read internal index', () => request(Store.scope('read', a, undefined, 'public'), root + '/rows/' + a, 'GET'));
    await denyIsolated('internal worker cannot write public source', () => request(Store.scope('source', a), PUBLIC_CATALOG + '/' + a, 'PUT', null));
    assert.equal((await publicProjector.project({ productKey: 'orphan', eventId: 'orphan-public' })).status, 'absent');
    assert.equal(await publicStore.readRow('orphan'), null);
    const master = { ...item('Nombre interno secreto'), codigo: '', id: 'internal-id-only', categoria: 'COMPRAS PARAGUAY',
      proveedores: [{ nombre: 'Proveedor reservado', url: 'https://reserved.invalid', precio: 10 }] };
    await writeSource(a, master);
    assert.equal((await projector.project({ productKey: a, eventId: 'master-change' })).status, 'indexed');
    assert.equal((await publicProjector.project({ productKey: a, eventId: 'master-change' })).status, 'indexed');
    const publicRow = await publicStore.readRow(a);
    assert.equal(publicRow.name, 'Nombre publicado distinto');
    const scopes = await raw();
    const privateAlias = M.digest('id:internal-id-only');
    const publicAlias = M.digest('key:' + a);
    assert.equal(scopes[ns].v1.identities[privateAlias][a], true);
    assert.equal(scopes.sv_product_picker_public_search.v1.identities[privateAlias], undefined);
    assert.equal(scopes.sv_product_picker_public_search.v1.identities[publicAlias][a], true);
    assert.doesNotMatch(JSON.stringify(publicRow), /reservado|secreto|precio|139/i);
    const publicLock = (await publicStore.readLock(a)).value;
    const publicLease = { ...publicLock, operationId: 'c'.repeat(64), fence: publicLock.fence + 1, phase: 'leased', leaseUntil: Date.now() + 1800 };
    delete publicLease.status;
    assert.equal(await publicStore.acquire(a, (await publicStore.readLock(a)).etag, publicLease), true);
    const publicTerminal = { ...publicLease, phase: 'committed', status: 'indexed' };
    await denyIsolated('matching product and fence cannot cross lane', () => request(Store.scope('commit', a, publicLease), pub.root, 'PATCH', {
      ['locks/' + a]: publicTerminal, ['identities/' + publicAlias + '/' + a]: true
    }));
    await publicStore.commit(a, publicLease, { [pub.root + '/locks/' + a]: publicTerminal });
    await write(PUBLIC_CATALOG + '/' + a, { nombre: 'Nuevo título público', precioUSD: 139 });
    assert.equal((await publicProjector.project({ productKey: a, eventId: 'public-change' })).status, 'indexed');
    assert.equal((await publicStore.readRow(a)).name, 'Nuevo título público');
    assert.equal((await store.readRow(a)).name, 'Nombre interno secreto');
    await writeSource(a, { ...master, catalogoVisible: false });
    assert.equal((await publicProjector.project({ productKey: a, eventId: 'no-longer-eligible' })).status, 'absent');
    const publicAfter = (await raw()).sv_product_picker_public_search.v1;
    assert.equal(publicAfter.rows?.[a], undefined);
    assert.ok(Object.values(publicAfter.grams || {}).every(posting => !Object.hasOwn(posting, a)));
    assert.equal(publicAfter.projections[a].status, 'absent');
    assert.equal(publicAfter.identities, undefined);
    outcomes.push({ scenario: 'public/internal separation, public update and master eligibility removal', status: 'passed' });
    assert.ok(writes.length > 0 && writes.every(write => write.method === 'PATCH' ?
      write.silent && write.status === 204 : !write.silent && write.status === 200));
    outcomes.push({ scenario: 'replay/no-op/delete/recreate', status: 'passed' });
    const report = { schema: 1, mockedData: true, rulesBytes: fs.statSync(rulesBase).size, compileMs: h.rulesCompileMs, writes, outcomes };
    fs.writeFileSync(path.join(out, 'proof.private.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } catch (error) {
    fs.writeFileSync(path.join(out, 'failure.private.json'), JSON.stringify({ code: error.code, httpStatus: error.httpStatus, method: error.method, writes, outcomes }));
    throw error;
  } finally {
    await h.close();
  }
});
