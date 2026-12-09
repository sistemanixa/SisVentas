'use strict';
const M = require('./product-picker-search-model');
const { MAX_PATCH_BYTES } = require('./projector');
const { MASTER, PUBLIC_CATALOG, lane } = require('./lanes');

const fail = (code, message) => Object.assign(new Error(message), { code });
const KiB = 1024, MiB = 1024 * KiB;
const MAX_RESPONSE = Object.freeze({ config: 8 * KiB, lock: 8 * KiB, row: 128 * KiB,
  projection: 256 * KiB, product: MiB, bootstrap: 8 * MiB });
const io = () => fail('SV_PRODUCT_PICKER_PROJECTOR_IO', 'No se confirmó el acceso al índice.');
const budget = () => fail('SV_PRODUCT_PICKER_DATA_BUDGET', 'La lectura excede el presupuesto de la proyección.');
const release = body => { if (body) void body.cancel().catch(() => {}); };

function within(signal, operation) {
  if (signal.aborted) return Promise.reject(io());
  return new Promise((resolve, reject) => {
    const stop = () => reject(io());
    signal.addEventListener('abort', stop, { once: true });
    Promise.resolve().then(() => {
      if (signal.aborted) throw io();
      return operation();
    }).then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

async function readJson(response, signal, maxBytes) {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes) { release(response.body); throw budget(); }
  if (!response.body) throw io();
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks = [];
  let bytes = 0, ended = false;
  try {
    for (;;) {
      const part = await within(signal, () => reader.read());
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxBytes) throw budget();
      chunks.push(decoder.decode(part.value, { stream: true }));
    }
    ended = true;
    chunks.push(decoder.decode());
    return { value: JSON.parse(chunks.join('')), bytes };
  } catch (error) {
    if (error.code === 'SV_PRODUCT_PICKER_DATA_BUDGET') throw error;
    throw io();
  } finally {
    if (!ended) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
function numericKey(key) {
  const value = Number(key);
  return /^-?0*\d{1,10}$/.test(key) && value >= -2147483648 && value <= 2147483647 ? value : null;
}
function compareKeys(left, right) {
  if (left === right) return 0;
  const a = numericKey(left), b = numericKey(right);
  if (a !== null && b !== null) return a - b || left.length - right.length;
  if (a !== null) return -1;
  if (b !== null) return 1;
  return left < right ? -1 : 1;
}
const scope = (phase, productKey, lease, laneId = 'internal') => ({
  uid: 'sv-product-picker-projector',
  token: {
    svProductPickerProjector: true, phase, lane: laneId,
    ...(productKey ? { productKey } : {}),
    ...(lease ? { generation: lease.generation, operationId: lease.operationId, fence: lease.fence } : {})
  }
});

function create({ databaseURL, accessToken, fetchImpl = fetch, timeoutMs = 5000, laneId = 'internal' }) {
  const definition = lane(laneId);
  const root = definition.root;
  const scoped = (phase, key, lease) => scope(phase, key, lease, laneId);
  const base = new URL(databaseURL);
  const local = base.protocol === 'http:' && base.hostname === '127.0.0.1' && base.port && base.searchParams.has('ns');
  const remote = base.protocol === 'https:' && /\.(?:firebaseio\.com|firebasedatabase\.app)$/.test(base.hostname) && !base.search && !base.port;
  if ((!local && !remote) || base.username || base.password || base.pathname !== '/' || base.hash ||
      local && (base.searchParams.size !== 1 || !M.key(base.searchParams.get('ns'))) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10000 || typeof accessToken !== 'function') {
    throw new TypeError('Configuración del proyector inválida.');
  }
  const keyPath = (path, key) => {
    if (!M.key(key)) throw new TypeError('Clave de proyección inválida.');
    return path + '/' + key;
  };
  async function request(method, path, identity, { header = {}, body, query, maxBytes = MAX_RESPONSE.lock } = {}) {
    const signal = AbortSignal.timeout(timeoutMs);
    const url = new URL(base);
    url.pathname = '/' + path.split('/').filter(Boolean).map(encodeURIComponent).join('/') + '.json';
    url.searchParams.set('auth_variable_override', JSON.stringify(identity));
    if (method === 'PATCH') url.searchParams.set('print', 'silent');
    for (const [key, value] of Object.entries(query || {})) url.searchParams.set(key, JSON.stringify(value));
    let response;
    try {
      const token = await within(signal, accessToken);
      if (typeof token !== 'string' || !token || /[\r\n]/.test(token)) throw Error('Missing OAuth credentials');
      response = await within(signal, () => fetchImpl(url, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...header },
        body, redirect: 'error', signal
      }));
    } catch {
      throw fail('SV_PRODUCT_PICKER_PROJECTOR_IO', 'No se confirmó el acceso al índice.');
    }
    if (response.status === 412) { release(response.body); return { conflict: true }; }
    if (!response.ok) {
      release(response.body);
      throw Object.assign(fail(response.status === 401 || response.status === 403 ? 'SV_PRODUCT_PICKER_PROJECTOR_DENIED' : 'SV_PRODUCT_PICKER_PROJECTOR_IO',
        'Firebase no aceptó la operación del índice.'), { httpStatus: response.status, method });
    }
    if (method === 'PATCH' && response.status !== 204) { release(response.body); throw io(); }
    return { ...(response.status === 204 ? { value: null, bytes: 0 } : await readJson(response, signal, maxBytes)), etag: response.headers.get('etag') };
  }
  const read = async (path, identity, maxBytes) => (await request('GET', path, identity, { maxBytes })).value;
  return {
    readConfig: () => read(root + '/config', scoped('config'), MAX_RESPONSE.config),
    async readLock(key) {
      const response = await request('GET', keyPath(root + '/locks', key), scoped('read', key), { header: { 'X-Firebase-ETag': 'true' } });
      if (!response.etag) throw fail('SV_PRODUCT_PICKER_PROJECTOR_IO', 'Falta la precondición de lectura.');
      return response;
    },
    readProjection: key => read(keyPath(root + '/projections', key), scoped('read', key), MAX_RESPONSE.projection),
    readRow: key => read(keyPath(root + '/rows', key), scoped('read', key), MAX_RESPONSE.row),
    readProduct: key => read(keyPath(MASTER, key), scoped('source', key), MAX_RESPONSE.product),
    readPublicProduct: key => {
      if (laneId !== 'public') throw TypeError('El índice interno no lee la ficha pública.');
      return read(keyPath(PUBLIC_CATALOG, key), scoped('public-source', key), MAX_RESPONSE.product);
    },
    async acquire(key, etag, lease) {
      if (typeof etag !== 'string' || !etag.trim() || etag.trim() === '*' || /[,\r\n]/.test(etag)) throw new TypeError('ETag inválido.');
      return !(await request('PUT', keyPath(root + '/locks', key), scoped('acquire', key, lease), {
        header: { 'if-match': etag }, body: JSON.stringify(lease)
      })).conflict;
    },
    async commit(key, lease, rootPatch) {
      const patch = {};
      for (const [path, value] of Object.entries(rootPatch)) {
        const parts = path.slice(root.length + 1).split('/');
        const fixed = parts.length === 2 && ['locks','rows','projections'].includes(parts[0]) && parts[1] === key;
        const identity = parts.length === 3 && parts[0] === 'identities' && /^[a-f0-9]{64}$/.test(parts[1]) && parts[2] === key;
        const gram = parts.length === 3 && parts[0] === 'grams' && /^(?:[a-f0-9]{2}){3,12}$/.test(parts[1]) && parts[2] === key;
        if (!path.startsWith(root + '/') || !(fixed || gram || identity && (value === true || value === null))) throw new TypeError('Destino de proyección inválido.');
        patch[parts.join('/')] = value;
      }
      const body = JSON.stringify(patch);
      if (!Object.hasOwn(patch, 'locks/' + key) || Buffer.byteLength(body) > MAX_PATCH_BYTES) throw new TypeError('Escritura de proyección inválida.');
      const result = await request('PATCH', root, scoped('commit', key, lease), { body });
      if (result.conflict) throw fail('SV_PRODUCT_PICKER_PROJECTOR_DENIED', 'La proyección perdió el turno.');
    },
    async listPage(cursor = null, limit = 50) {
      if (cursor !== null && !M.key(cursor) || !Number.isInteger(limit) || limit < 2 || limit > 50) throw new TypeError('Página inválida.');
      const result = await request('GET', definition.source, scoped('bootstrap'), {
        query: { orderBy: '$key', limitToFirst: limit, ...(cursor ? { startAt: cursor } : {}) },
        maxBytes: MAX_RESPONSE.bootstrap
      });
      if (result.value !== null && !M.plain(result.value)) throw new TypeError('Página de catálogo inválida.');
      const keys = Object.keys(result.value || {}).sort(compareKeys);
      if (keys.length > limit || keys.some((key, index) => !M.key(key) ||
          (cursor !== null && key !== cursor && compareKeys(key, cursor) <= 0) ||
          (index > 0 && compareKeys(keys[index - 1], key) >= 0))) throw new TypeError('Página de catálogo inválida.');
      const page = keys.filter(key => key !== cursor);
      return { keys: page, next: keys.length === limit ? page.at(-1) ?? null : null, responseBytes: result.bytes };
    }
  };
}

module.exports = { create, scope, MAX_RESPONSE };
