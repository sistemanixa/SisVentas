'use strict';

// Offline assembly only. Callers provide the reviewed maps, never a live path.
// Keys in packageFiles are relative to the native package root.
const {createHash} = require('node:crypto');
const Relations = require('./purchase-delete-relations-overlay.cjs');
const Draft = require('./purchase-draft-command-overlay.cjs');
const Sales = require('./sale-delete-runtime-overlay.cjs');
const HF = require('./sale-delete-history-financial-runtime-overlay.cjs');
const Support = require('./delete-v4-package.cjs');
const sha = b => createHash('sha256').update(b).digest('hex');
const map = (names, fn) => Object.fromEntries(names.map(n => [n, fn(n)]));
const hashes = files => map(Object.keys(files), n => sha(files[n]));
const pick = (files,names) => map(names,n => files[n]);
const money = '8d121746445718ca9b765094a3b6077ac94326785e5d47f92c22e41d73a94461';
const common = {
  'record-list-model.js':'cb3f886b58f175da915a689f01f0a8bf375b5c5a8ba37de511a209d4f5a82e76',
  'commercial-models/commercial-money.js':money,
  'commercial-models/commercial-money.v1.js':money,
  'payment-membership-index.js':'20c363d4de496927f4120f304263a5ee688edd9d0bd3da680b5c08f1f85e4adb',
  'payment-membership-matcher.js':'ce9ae6b3cfe77ea98294570c7b26a6ca2ffb7954a89491f3a7111e93b3e479c2',
  'commission-calculations.js':'63ed57d8a68db654281a46f12d9d274f133cd4600a7670ff427978afea1423f0'
};
const purchaseBase = Object.freeze({
  ...common,
  'labor-guard.js':'b0c67c6dcccecf487426d5520665076bed1f18ae3dcd50687780b12768cbf8b0',
  'labor-rtdb-store.js':HF.BASE_HASHES['labor-rtdb-store.js'],
  'purchase-delete-server.js':'173025c10f0fb4f29def7e5aabe4bdf9eda0e6fe90969ede34214de436d428e8',
  'purchase-manual-delete-review.js':'5419329fdd6d6009c7d56f99c27140b7d042e3b6ded1a80e2d3753c58a017afa',
  'purchase-order-delete.js':'a46eae980511b79c434fa93bd3b37ce18aaaecdeb37573cde6f53ae26124d64a',
  'purchase-order-delete-model.js':'fe9a9a166f200b34d4fe9ea0680b9f4b1ac1278729a4e54e01796176f37329a4',
  'commercial-models/purchase-receipt-costs.v1.js':'f2d15b83a8e511154d620b75ca9cfb5ad8613c8a802abf396731d20889026aad',
  'payment-snapshot.js':'c807067ac0dd678d0bf37b7a06b1b0b3ae82641ddfa8dee47290419b5cb9b559',
  'labor-write-gateway.js':'541e242019097e7b00e2b69b05f0a66921541d930f2455e2dc42e962208fe18f'
});
const saleBase = Object.freeze({
  ...common,...HF.BASE_HASHES,
  'payment-snapshot.js':'b7a70825811014dc0fd7ae175431c7c4f3570591273ff275b7b4d87d05dbe73e',
  'ot-delete-policy.js':'2d012c36772691e8e504e0a013f4310f0abb923a734c5946627ade7422144a90',
  'labor-write-gateway.js':'ff76c1618e76be2296a0df828adc6e45fe451016da223bffb184a6d18404ec33'
});
const purchaseSources = Object.freeze([...new Set([...Relations.SOURCES,...Draft.SOURCES])]);
const fail = message => { throw Error(message); };
function check(files, names, pins) {
  for (const obj of [files,pins]) {
    if (!obj || Object.keys(obj).length!==names.length || names.some(n=>!Object.hasOwn(obj,n))) fail('Exact file maps required');
  }
  for (const name of names) {
    if (!Buffer.isBuffer(files[name]) || sha(files[name])!==pins[name]) fail('Unexpected bytes: '+name);
  }
}

// Verify every submitted byte before normalizing Git text inputs. The native
// files stay byte-exact and the derived leaves do not vary by core.autocrlf.
function reviewed(sources,names,expectedSourceHashes) {
  check(sources,names,expectedSourceHashes);
  return map(names,n=>Buffer.from(sources[n].toString('utf8').replace(/\r\n/g,'\n')));
}

function purchase({baselines,sources,expectedSourceHashes}) {
  check(baselines,Object.keys(purchaseBase),purchaseBase);
  sources=reviewed(sources,purchaseSources,expectedSourceHashes);
  const first=pick(sources,Relations.SOURCES);
  // Recover the intermediate flag-only variant. Draft verifies the final
  // server against its exact reviewed hunks and this intermediate baseline.
  const server='purchase-delete-server.js';
  first[server]=Buffer.from(baselines[server].toString().replace('clientAccounts:true});','clientAccounts:true,saleDeleteRelations:true});'));
  const initial=Relations.derive({baselines:pick(baselines,Relations.BASES),sources:first,
    expectedBaseHashes:pick(purchaseBase,Relations.BASES),expectedSourceHashes:hashes(first)});
  const second=pick({...baselines,...initial.files},Draft.BASES);
  const last=Draft.derive({baselines:second,sources:pick(sources,Draft.SOURCES),
    expectedBaseHashes:hashes(second),expectedSourceHashes:hashes(pick(sources,Draft.SOURCES))});
  const packageFiles={...initial.files,...last.files};
  Support.checkImports(pick(packageFiles,[...Relations.LEAVES,...Object.keys(Support.purchase),'purchase-draft-delete-policy.js']),
    Object.keys(purchaseBase),fail);
  return {packageFiles,manifest:{kind:'v4-oc49-delete',activation:false,baseHashes:purchaseBase,
    sourceHashes:{...expectedSourceHashes},packageHashes:hashes(packageFiles)}};
}

function sale({baselines,sources,expectedSourceHashes}) {
  check(baselines,Object.keys(saleBase),saleBase);
  sources=reviewed(sources,Sales.SOURCES,expectedSourceHashes);
  const result=Sales.derive({baselines:pick(baselines,HF.NAMES),sources,
    expectedBaseHashes:HF.BASE_HASHES,expectedSourceHashes:hashes(sources)});
  return {packageFiles:result.packageFiles,manifest:{...result.manifest,kind:'v4-native20-delete',
    files:result.manifest.packageHashes,baseHashes:saleBase,sourceHashes:{...expectedSourceHashes}}};
}
module.exports={purchase,sale,purchaseBase,saleBase,purchaseSources,saleSources:Sales.SOURCES};
