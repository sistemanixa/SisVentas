'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('read-only purchase preview blocks recovery even when invoked directly', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../js/modules/exterior-preparation.js'), 'utf8');
  const fn = source.match(/^    async function preparationAction\(action\)\{[\s\S]*?^    \}/m)?.[0];
  assert.ok(fn);
  for (const readOnly of [true, false]) {
    let calls = 0;
    const ctx = {
      readOnly, busy: false, current: () => true, blocked: () => false, ownRecovery: () => true,
      status: '', render() {}, reopenRequired: false, refreshAfterAction() {},
      root: {}, ctx: { resolvePending: async () => { calls++; return { committed: false }; } }
    };
    const action = vm.runInNewContext('(' + fn + ')', ctx);
    await action('recover');
    assert.equal(calls, readOnly ? 0 : 1);
  }
});
