'use strict';
const M = require('./product-picker-search-model');
const { lane, MASTER, publicRow, publishedCode } = require('./lanes');

const ROOT = lane().root;
const SOURCE = MASTER;
const MODEL_HASH = lane().modelHash;
const MAX_PATCH_BYTES = 2 * 1024 * 1024;
const GRAM = /^(?:[a-f0-9]{2}){3,12}$/;
const HASH = /^[a-f0-9]{64}$/;
const leaseMs = 25000;
const problem = (code, message) => Object.assign(new Error(message), { code });
const retry = message => problem('SV_PRODUCT_PICKER_PROJECTOR_RETRY', message);
const invalid = message => problem('SV_PRODUCT_PICKER_PROJECTION_INVALID', message);
const has = (data, name) => Object.hasOwn(data, name);
const exact = (value, keys) => M.plain(value) && Object.keys(value).length === keys.length && keys.every(key => has(value, key));
const projectionPath = (root, key) => root + '/projections/' + key;
const rowPath = (root, key) => root + '/rows/' + key;
const lockPath = (root, key) => root + '/locks/' + key;

function searchHash(row) {
  if (row === null) return null;
  const { sourceHash, ...searchFields } = row;
  return M.digest(searchFields);
}

function identity(key, source, laneId) {
  if (laneId === 'public') {
    const code = publishedCode(source.master).trim().toUpperCase();
    return code ? 'codigo:' + code : 'key:' + key;
  }
  const code = String(source.codigo || '').trim().toUpperCase();
  const id = String(source.id || source.idProducto || '').trim();
  return code ? 'codigo:' + code : id ? 'id:' + id : 'key:' + key;
}

const absent = identityHash => ({ status: 'absent', row: null, rowHash: null, grams: {}, identityHash });
function classify(key, source, laneId = 'internal') {
  let identityHash = null;
  if (laneId === 'internal' && M.plain(source)) {
    identityHash = M.digest(identity(key, source, laneId));
    if (!M.active(source)) return absent(identityHash);
  }
  try {
    const row = laneId === 'public' ? publicRow(key, source) : M.project(key, source);
    if (row === null) return absent(identityHash);
    if (laneId === 'public') identityHash = M.digest(identity(key, source, laneId));
    const grams = Object.fromEntries(M.grams(row).map(gram => [gram, true]));
    return { status: 'indexed', row, rowHash: searchHash(row), grams, identityHash };
  } catch (error) {
    if (error.code !== 'SV_PRODUCT_PICKER_REVIEW') throw error;
    return { status: 'review', row: null, rowHash: null, grams: {}, identityHash };
  }
}

function stored(key, projection, row, laneId = 'internal') {
  if (projection === null && row === null) return { status: 'absent', rowHash: null, grams: {}, identityHash: null };
  if (!M.plain(projection) || projection.schema !== 1 ||
      Object.keys(projection).some(field => !['schema', 'status', 'rowHash', 'grams', 'identityHash'].includes(field)) ||
      !['indexed', 'absent', 'review'].includes(projection.status)) throw invalid('Estado previo de proyección inválido.');
  const identityHash = projection.identityHash ?? null;
  if (has(projection, 'identityHash') && (typeof identityHash !== 'string' || !HASH.test(identityHash) ||
      laneId === 'public' && projection.status !== 'indexed')) throw invalid('Grupo previo de identidad inválido.');
  const grams = projection.grams ?? {};
  if (!M.plain(grams) || Object.keys(grams).length > 4096 || Object.entries(grams).some(([key, value]) => !GRAM.test(key) || value !== true)) {
    throw invalid('Términos previos de proyección inválidos.');
  }
  if (projection.status === 'indexed') {
    if (row?.schema !== 1 || row.productKey !== key || row.active !== true || !HASH.test(row.sourceHash || '') ||
        projection.rowHash !== searchHash(row) || M.digest(grams) !== M.digest(Object.fromEntries(M.grams(row).map(gram => [gram, true])))) {
      throw invalid('La fila y sus términos previos no coinciden.');
    }
  } else if (row !== null || Object.keys(grams).length || has(projection, 'rowHash')) {
    throw invalid('El estado previo de baja o revisión contiene una fila.');
  }
  return { status: projection.status, rowHash: projection.rowHash ?? null, grams, identityHash };
}

function buildPatch({ key, lock, previous, previousExists, target, root = ROOT }) {
  const patch = { [lockPath(root, key)]: { ...lock, phase: 'committed', status: target.status } };
  const identityChanged = previous.identityHash !== target.identityHash;
  const changed = !previousExists || previous.status !== target.status || previous.rowHash !== target.rowHash || identityChanged;
  if (changed) {
    if (previous.rowHash !== target.rowHash) patch[rowPath(root, key)] = target.row;
    patch[projectionPath(root, key)] = {
      schema: 1, status: target.status,
      ...(target.rowHash ? { rowHash: target.rowHash } : {}),
      ...(target.identityHash ? { identityHash: target.identityHash } : {}),
      ...(Object.keys(target.grams).length ? { grams: target.grams } : {})
    };
    for (const gram of Object.keys(previous.grams)) if (!has(target.grams, gram)) patch[root + '/grams/' + gram + '/' + key] = null;
    for (const gram of Object.keys(target.grams)) if (!has(previous.grams, gram)) patch[root + '/grams/' + gram + '/' + key] = true;
  }
  if (identityChanged) {
    if (previous.identityHash) patch[root + '/identities/' + previous.identityHash + '/' + key] = null;
    if (target.identityHash) patch[root + '/identities/' + target.identityHash + '/' + key] = true;
  }
  const bytes = Buffer.byteLength(JSON.stringify(patch));
  if (bytes > MAX_PATCH_BYTES) throw invalid('La proyección excede el tamaño permitido.');
  return { patch, bytes, changed };
}

function sameLock(a, b) {
  return a?.generation === b.generation && a?.operationId === b.operationId && a?.fence === b.fence;
}

function create({ store, now = Date.now, laneId = 'internal' }) {
  const definition = lane(laneId);
  async function readSource(key) {
    if (laneId !== 'public') return store.readProduct(key);
    const [master, entry] = await Promise.all([store.readProduct(key), store.readPublicProduct(key)]);
    return { master, entry };
  }
  async function project({ productKey: key, eventId }) {
    if (!M.key(key) || typeof eventId !== 'string' || !eventId || eventId.length > 512) throw invalid('Señal de producto inválida.');
    const config = await store.readConfig();
    if (!config || config.schema !== 1 || config.modelHash !== definition.modelHash || !M.key(config.generation) ||
        typeof config.ready !== 'boolean') throw retry('Generación del índice indisponible.');
    const { generation } = config;
    const operationId = M.digest([laneId, generation, key, eventId]);
    const prior = await store.readLock(key);
    const old = prior.value;
    if (old !== null && (!exact(old, old.phase === 'committed' ? ['schema','generation','operationId','fence','leaseUntil','phase','status'] :
        ['schema','generation','operationId','fence','leaseUntil','phase']) || old.schema !== 1 || !M.key(old.generation) ||
        !HASH.test(old.operationId) || !Number.isSafeInteger(old.fence) || old.fence < 1 ||
        !Number.isSafeInteger(old.leaseUntil) || !['leased','committed'].includes(old.phase))) throw invalid('Fencing anterior inválido.');
    if (old?.generation === generation && old.operationId === operationId && old.phase === 'committed') return { status: old.status, replayed: true };
    const before = now();
    if (old?.phase === 'leased' && old.leaseUntil > before) throw retry('Proyección en curso.');
    const fence = (old?.fence ?? 0) + 1;
    if (!Number.isSafeInteger(fence)) throw invalid('Se agotó la secuencia de proyección.');
    const lock = { schema: 1, generation, operationId, fence, leaseUntil: before + leaseMs, phase: 'leased' };
    if (!await store.acquire(key, prior.etag, lock)) throw retry('Otra ejecución inició la proyección.');

    const [state, row, firstSource] = await Promise.all([store.readProjection(key), store.readRow(key), readSource(key)]);
    const previous = stored(key, state, row, laneId);
    const target = classify(key, firstSource, laneId);
    const latest = classify(key, await readSource(key), laneId);
    if (latest.status !== target.status || latest.rowHash !== target.rowHash || latest.identityHash !== target.identityHash) throw retry('El producto volvió a cambiar.');
    if (now() >= lock.leaseUntil) throw retry('Venció la ejecución de proyección.');
    const { patch, bytes, changed } = buildPatch({ key, lock, previous, previousExists: state !== null, target: latest, root: definition.root });
    try { await store.commit(key, lock, patch); }
    catch (error) {
      const terminal = (await store.readLock(key)).value;
      if (!sameLock(terminal, lock) || terminal.phase !== 'committed' || terminal.status !== latest.status) throw error;
    }
    return { status: latest.status, changed, bytes, paths: Object.keys(patch).length };
  }
  return { project };
}

module.exports = { ROOT, SOURCE, MODEL_HASH, MAX_PATCH_BYTES, classify, stored, buildPatch, create };
