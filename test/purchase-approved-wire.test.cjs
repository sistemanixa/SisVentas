'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Wire=require('../js/core/purchase-approved-wire.v1'),F=require('../cotizador/sale-financial-dependencies-model'),fixture=require('./helpers/purchase-approved-protocol-fixture.cjs');
function assertRtdbKeys(value){if(value&&typeof value==='object')for(const [key,child]of Object.entries(value)){assert.doesNotMatch(key,/[.#$\[\]\/\x00-\x1f]/);assertRtdbKeys(child);}}
test('persisted approvals and private before-images are legal RTDB values; slash paths occur only as scalar data',()=>{
 const f=fixture();assertRtdbKeys(f.approval);assertRtdbKeys(f.privateSource);assert.equal(Object.hasOwn(f.approval,'patch'),false);assert.equal(f.privateSource.originals[0].path,'sisventas/ventas/sale_fixture');
 const normalized=F.normalizeRtdb(f.approval),patch=Wire.buildPatch(normalized);assert.equal(patch['sisventas/ventas/sale_fixture/costoTotal'],24);assert.equal(patch['sv_purchase_receipts/'+f.approval.operationId].proofs.targets[f.approval.lastTargetSlot],true);assert.deepEqual(patch['sv_purchase_changes/'+f.approval.operationId].at,{'.sv':'timestamp'});
});
test('broken chain or an object-valued target never reaches SDK serialization',()=>{
 for(const mutate of [a=>a.targets[1].previousSlot='1',a=>a.lastTargetSlot='999',a=>a.targets[0].value={nested:1},a=>a.targets.push({...a.targets[0]})]){const approval=fixture().approval;mutate(approval);assert.throws(()=>Wire.buildPatch(approval));}
});
test('browser and server wire builders have byte-identical canonical source',()=>{
 assert.equal(fs.readFileSync(path.join(__dirname,'../js/core/purchase-approved-wire.v1.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../cotizador/commercial-models/purchase-approved-wire.v1.js'),'utf8'));
});
