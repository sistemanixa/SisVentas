'use strict';

// V4 only. The two native images have older OT writers. Package the exact
// V4 proof readers privately, never replace an installed OT writer.
const crypto = require('node:crypto');
const path = require('node:path').posix;
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const lf = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n');
const shared = {
  'ot-fields-model.js': '9fa3432873ccf5ce7c6b523c9d5f8b1424f73fe457196d303577e13cac822db7'
};
const purchase = Object.freeze({
  ...shared,
  'purchase-exterior-source-shape.js': '2598a5ade07d0be78ea44678ee2a51f85ebd6438bc1d7c346f0fdf42a5239d51',
  'commercial-models/purchase-exterior-close-money.v1.js': '1ddef907f667f9b2025a4ea54ff5974e67100b9c95bb976b5a9170942947e4bd'
});
const sale = Object.freeze({
  ...shared,
  'sale-delete-live-financial-evidence.js': '2df2f5f738d220289f8b88b9a77ee98550fcd877b727dc6967e54e8521f63a72',
  'sale-delete-targeted-evidence.js': '8f4a322061e3ff59d6fafb99b339097d7cbab68c1ea7f62ddb11ac500c59b0bd',
  'sale-delete-target-index.js': 'e99a698fde702fbe6b28c36a725595d7365d1ef7f2aa0dbe4607f0a3984e625c',
  'sale-delete-target-index-delta.js': '08d31a797f5f0f1a1bea09578e81f66b8fdff7407e50f53a9113a517537ca458',
  'sale-delete-target-financial.js': '9b55052a288684d195031a04e8e1896c9384eca7efa28ad7baa972ef6183d0c5',
  'sale-delete-delivery-reversal.js': 'fcf96df2842e4d4de1919ddd4a28067faf0abe0f59e5c8f8f9eff821045c7812'
});
const proofInputs = Object.freeze({
  'ot-physical-confirmation-model.js': '1a1518221a4d57a47b74284ae39514975cc2f051d54a28a7dbd825ebb78ec618',
  'ot-delivery-model.js': '004cdf77dc2e50a90a75b256f72437b80349db60d3b065f1cd4ea2e674a82c2e',
  'ot-delivery.js': '686fe68bc2701bd6746509da519437459b6748a1c27ed0d78dd21f621d49a66a'
});
const proofName = 'sale-delete-ot-proof-v4.js';
function checked(sources, pins, fail) {
  return Object.fromEntries(Object.entries(pins).map(([name, pin]) => {
    if (!Buffer.isBuffer(sources[name]) || sha(lf(sources[name])) !== pin) fail('V4 source changed: ' + name);
    return [name, Buffer.from(sources[name])];
  }));
}

function checkImports(files, preserved, fail) {
  const allowed = new Set([...Object.keys(files), ...preserved]);
  for (const [name, bytes] of Object.entries(files)) {
    const text = lf(bytes);
    const imports = [...text.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
    if (imports.length !== [...text.matchAll(/\brequire\s*\(/g)].length) fail('Dynamic dependency: ' + name);
    for (const [,ref] of imports) {
      if ((name === proofName && ref === 'node:crypto') ||
          (name === 'sale-delete-delivery-reversal.js' && ref === 'node:util')) continue;
      const id = ref.endsWith('.js') ? ref : ref + '.js';
      if (!ref.startsWith('./') || ref.includes('\\') || ref.includes('..') ||
          !allowed.has(path.join(path.dirname(name), id))) fail('Dependency outside reviewed closure: ' + ref);
    }
  }
}

function saleDependencies(sources, fail) {
  const files = checked(sources, sale, fail);
  const originals = checked(sources, proofInputs, fail);
  function section(name, from, to) {
    const text = lf(originals[name]);
    const begin = text.indexOf(from), end = text.indexOf(to, begin + 1);
    if (begin < 0 || end < 0 || text.lastIndexOf(from) !== begin) fail('Missing or ambiguous reader: ' + from);
    return text.slice(begin, end).trimEnd();
  }
  const delivery = 'ot-delivery.js', model = 'ot-delivery-model.js';
  files[proofName] = Buffer.from([
    "'use strict';",
    "const crypto=require('node:crypto'),{digest}=require('./labor-guard'),{normalizeRtdb}=require('./payment-membership-index');",
    section(model, 'const key=', 'function amount('),
    section(model, 'function allocation(', 'function selections('),
    'const Model={allocation};',
    section('ot-physical-confirmation-model.js', 'function hash(', 'function confirm('),
    section(delivery, 'const fail=', 'function seal('),
    section(delivery, 'function verifyUndoStock(', 'function reverse('),
    'module.exports=Object.freeze({key,confirmationSignature,undoProof,verifyUndoStock});', ''
  ].join('\n'));
  // The stock revision check added in b2dd261b must not change the
  // private proof reader or include the installed delivery writer.
  if (sha(files[proofName]) !== '891b14b1928ee0f7e22978174b95793cf874333e56937b3366b07c5bb064f4be') {
    fail('Unexpected OT proof reader');
  }
  const reversal = 'sale-delete-delivery-reversal.js';
  let text = lf(files[reversal]);
  for (const [moduleName, count] of [['ot-delivery-model',1],['ot-physical-confirmation-model',1],['ot-delivery',2]]) {
    const from = "require('./" + moduleName + "')";
    if (text.split(from).length !== count + 1) fail('Reader import changed: ' + moduleName);
    text = text.replaceAll(from, "require('./sale-delete-ot-proof-v4')");
  }
  files[reversal] = Buffer.from(text);
  return files;
}

function purchaseDependencies(sources) {
  const fail = message => { throw Error(message); };
  const files = checked(sources, purchase, fail);
  checkImports(files, ['sale-financial-dependencies-model.js','record-list-model.js','commercial-models/commercial-money.v1.js'], fail);
  return files;
}

module.exports = {sale, purchase, proofInputs, checkImports, saleDependencies, purchaseDependencies};
