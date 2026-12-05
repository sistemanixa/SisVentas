'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Stock=require('../scripts/lib/purchase-stock-create-direct-rules.cjs'),V2=require('../scripts/lib/purchase-approved-direct-rules.cjs'),V3=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const file=process.env.SV_PURCHASE_RULES_BASE;
test('base V3 no modifica ningún permiso ni validador de los carriles compartidos',{skip:!file},()=>{
 const input=JSON.parse(fs.readFileSync(file)),before=structuredClone(input),stock=Stock.build(input),base=V2.metadataBase(input);
 assert.deepEqual(input,before);
 for(const key of ['sv_purchase_approvals','sv_purchase_receipts','sv_purchase_protocol','sv_purchase_approval_sources','sv_purchase_commercial_active']){
  if(key!=='sv_purchase_commercial_active')assert.equal(base.rules[key]['.read'],false);
  assert.equal(base.rules[key]['.write'],false);delete base.rules[key];
 }
 for(const key of ['sv_commercial_pages_config','sv_client_accounts_config'])if(!stock.rules[key]?.ready){delete base.rules[key].ready;}
 assert.deepEqual(base,stock);
});
test('metadata V3 queda cerrada hasta que V3 instale su admisión propia',{skip:!file},()=>{
 const base=V2.metadataBase(JSON.parse(fs.readFileSync(file))).rules;
 assert.equal(base.sv_purchase_receipts.$op['.write'],false);
 assert.equal(base.sv_purchase_approvals.$op['.write'],false);
 assert.equal(base.sv_purchase_receipts.$op.$other['.validate'],false);
 assert.equal(base.sv_purchase_approval_sources['.read'],false);
 assert.equal(base.sv_purchase_commercial_active['.write'],false);
});
test('V3 pierde solamente las admisiones V2 superadas, conserva hojas y no crea grants padres',{skip:!file},()=>{
 const input=JSON.parse(fs.readFileSync(file)),full=V3.build(input),legacy=V2.build(input);
 for(const field of ['items','compraConfirmacion','ordenesIds'])assert.equal(full.rules.sisventas.listas_materiales.$record[field]['.write'],undefined);
 assert(!full.rules.sv_purchase_changes.$op.schema['.validate'].includes('=== 2'));
 assert(full.rules.sv_purchase_changes.$op.schema['.validate'].includes('=== 3'));
 assert(full.rules.sv_purchase_receipts.$op['.write'].includes("approvalSchema').val() === 2"));
 assert(!full.rules.sv_purchase_receipts.$op['.write'].includes("records/20"));
 assert(legacy.rules.sv_purchase_receipts.$op['.write'].includes("records/20"));
 const source=full.rules.sisventas.listas_materiales.$record;
 assert(source.audit['.validate'].includes("newData.val() === data.val()"));
 assert(source.audit['.validate'].includes("proofs/records"));
 assert.equal(source.audit['.write'],undefined);
 assert(source._svPurchaseOperation['.validate'].includes("newData.val() === data.val()"));
});
