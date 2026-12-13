'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const required=['commercial-money.v1.js','stock-clean.v1.js','stock-clean-commit.v1.js','stock-clean-ot-patch.v1.js','stock-clean-ot-adapter.v1.js','stock-clean-ot-lifecycle-bridge.v1.js','stock-clean-ot-session.v1.js','purchase-order-models.v1.js','purchase-order-receipt-adapter.v1.js','stock-model-digest.js','ot-material-rows-model.js','ot-close-domain-model.js','claim-delete-policy.js','claim-business-model.v1.js','claim-link-repair-model.v1.js','purchase-preparation-cancel-clean.v1.js'];
const globals=['SVCommercialMoney','SVStockClean','SVStockCleanCommit','SVStockCleanOTPatch','SVStockCleanOTAdapter','SVStockCleanOTLifecycleBridge','SVStockCleanOTSession','SVPurchaseOrderModels','SVPurchaseOrderReceiptAdapter','SVClaimBusinessModel','SVClaimLinkRepair','SVPurchasePreparationCancelClean'];
test('HTML y shell declaran los módulos en orden y exponen sus API sin activar operaciones',()=>{
 const scripts=Array.from(read('index.html').matchAll(/<script[^>]+src=["']([^"']+)/g),m=>m[1].split('?')[0]);
 const sw=read('sw.js'),context=vm.createContext({structuredClone,TextEncoder,URL,crypto:globalThis.crypto});
 context.window=context;
 let previous=-1;
 for(const file of required){
  const relative='js/core/'+file;
  const index=scripts.findIndex(src=>src.endsWith('/'+file));
  assert.ok(index>previous,file);
  previous=index;
  assert.ok(sw.includes('./'+relative),relative);
  vm.runInContext(read(relative),context,{filename:file});
 }
 for(const api of globals)assert.equal(typeof context[api],'object',api);
 assert.equal(context.SVPurchaseExteriorCancellation,undefined);
});
