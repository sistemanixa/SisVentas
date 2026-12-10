'use strict';
const Policy=require('../js/core/purchase-action-policy.v1');

const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { test } = require('node:test');

const candidate = process.env.SV_PURCHASE_SOURCE_ROOT || path.join(__dirname, '..');
const load = createRequire(path.resolve(candidate, 'js/core/purchase-approved-writes.js'));
const wire = load.resolve('./purchase-approved-wire.v1');
const createWriter = load('./purchase-approved-writes');
function createFixtureWriter(options) {
  const previousWire = require.cache[wire];
  require.cache[wire] = { exports: { buildPatch: approval => ({ commit: approval.operationId }) } };
  try {
    return createWriter(options);
  } finally {
    if (previousWire) require.cache[wire] = previousWire;
    else delete require.cache[wire];
  }
}

const operationId = 'purchase_fixture_01';
const actor = { uid: 'fixture-admin', role: 'admin', permissions:{indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}},permissionRevision: 1, authorityRevision: 'session-1' };
const action = { kind: 'manual-order', input: { expectedHash: 'a'.repeat(64) } };
const requestPath = 'sv_purchase_requests/' + operationId;
const approvalPath = 'sv_purchase_approvals/' + operationId;
const receiptPath = 'sv_purchase_receipts/' + operationId;
const pendingPath = 'sv_purchase_pending/' + operationId;

function fixture(commit = 'accepted') {
  const values = new Map();
  const descriptors = new Map();
  const listeners = new Map();
  const sessionListeners = new Set();
  const writes = [];
  let signedIn = true;
  let sequence = 0;
  const snapshot = key => ({ val: () => structuredClone(values.get(key) ?? null) });
  function publish(key, value) {
    values.set(key, value);
    for (const listener of [...(listeners.get(key) || [])]) listener(snapshot(key));
  }
  const sdk = {
    ref: (_db, key) => key,
    get: async key => snapshot(key),
    onValue(key, callback) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      const active = listeners.get(key);
      active.add(callback);
      callback(snapshot(key));
      return () => active.delete(callback);
    },
    async update(_ref, patch) {
      const [key, value] = Object.entries(patch)[0];
      writes.push(key);
      if (key !== 'commit') return publish(key, value);
      if (commit === 'stale') throw Object.assign(Error('CAS rechazado'), { code: 'PERMISSION_DENIED' });
      publish(pendingPath, true);
      publish(receiptPath, { operationId, actorUid: actor.uid, committed: true });
      if (commit === 'lost') return new Promise(() => {});
    }
  };
  function writer() {
    return createFixtureWriter({
      sdk, db: {}, session: () => signedIn ? actor : null,allowed:(actor,kind,input,original)=>Policy.allowed({role:actor.role,permissions:actor.permissions,kind,input,original}), timeoutMs: 60,
      subscribeSessionEnd(callback) {
        sessionListeners.add(callback);
        return () => sessionListeners.delete(callback);
      },
      makeId: () => ++sequence === 1 ? operationId : 'purchase_fixture_' + sequence,
      descriptor: {
        get: uid => structuredClone(descriptors.get(uid)),
        set: (uid, value) => descriptors.set(uid, structuredClone(value)),
        remove: uid => descriptors.delete(uid)
      }
    });
  }
  return {
    writer, writes, publish, listeners, sessionListeners,
    descriptor: () => descriptors.get(actor.uid),
    logout(notify = false) {
      signedIn = false;
      if (notify) for (const listener of [...sessionListeners]) listener();
    },
    approve: () => publish(approvalPath, { schema: 2, operationId, actorUid: actor.uid })
  };
}

test('late approval survives a timeout without resending the request', async () => {
  const f = fixture();
  await assert.rejects(f.writer().execute(action), { code: 'SV_PURCHASE_APPROVAL_PENDING' });
  assert.equal(f.descriptor().operationId, operationId);
  assert.equal(f.listeners.get(approvalPath).size, 0);
  const resumed = f.writer().execute(action);
  f.approve();
  await setImmediatePromise();
  assert.deepEqual(f.writes, [requestPath, 'commit']);
  f.publish(pendingPath, null);
  assert.equal((await resumed).committed, true);
  assert.equal(f.descriptor(), undefined);
});

function setImmediatePromise() {
  return new Promise(resolve => setImmediate(resolve));
}

test('lost commit ACK and late projection recover with a new writer and the same ID', async () => {
  const f = fixture('lost');
  const first = f.writer().execute(action);
  f.approve();
  await assert.rejects(first, { code: 'SV_PURCHASE_APPROVAL_PENDING' });
  assert.equal(f.descriptor().phase, 'projecting');
  assert.equal(f.descriptor().operationId, operationId);
  assert.equal(f.listeners.get(pendingPath).size, 0);
  const resumed = f.writer().execute(action);
  await setImmediatePromise();
  assert.equal(f.listeners.get(pendingPath).size, 1);
  assert.deepEqual(f.writes, [requestPath, 'commit']);
  f.publish(pendingPath, null);
  assert.equal((await resumed).operationId, operationId);
  assert.equal(f.descriptor(), undefined);
});

test('approval arriving after logout releases the listener and cannot commit', async () => {
  const f = fixture();
  const result = f.writer().execute(action);
  await setImmediatePromise();
  assert.equal(f.listeners.get(approvalPath).size, 1);
  f.logout();
  f.approve();
  await assert.rejects(result, { code: 'SV_PURCHASE_SESSION' });
  assert.equal(f.listeners.get(approvalPath).size, 0);
  assert.deepEqual(f.writes, [requestPath]);
});

test('session-end notification detaches listeners immediately and preserves the descriptor', async () => {
  const f = fixture();
  const result = f.writer().execute(action);
  await setImmediatePromise();
  assert.equal(f.listeners.get(approvalPath).size, 1);
  assert.equal(f.sessionListeners.size, 1);
  f.logout(true);
  assert.equal(f.listeners.get(approvalPath).size, 0);
  assert.equal(f.sessionListeners.size, 0);
  await assert.rejects(result, { code: 'SV_PURCHASE_SESSION' });
  assert.equal(f.descriptor().operationId, operationId);
  assert.deepEqual(f.writes, [requestPath]);
});

test('stale dependency rejection cannot report success or resend the old commit', async () => {
  const f = fixture('stale');
  const first = f.writer().execute(action);
  f.approve();
  await assert.rejects(first, { code: 'SV_PURCHASE_APPROVAL_PENDING' });
  assert.equal(f.descriptor().phase, 'committing');
  const resumed = f.writer().execute(action);
  f.publish(receiptPath, { operationId, actorUid: actor.uid, committed: false, rejected: true });
  await assert.rejects(resumed, { code: 'SV_PURCHASE_NOT_COMMITTED' });
  assert.deepEqual(f.writes, [requestPath, 'commit']);
  assert.equal(f.descriptor(), undefined);
});
