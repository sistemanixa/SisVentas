'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {build,integrated}=require('./helpers/payment-history-rules-lab.cjs');
test('historial completo conserva íntegra la referencia y sólo factoriza dos lecturas iguales',{skip:!process.env.SV_OT_FIELDS_RULES_BASE},()=>{
 const bytes=require('node:fs').readFileSync(process.env.SV_OT_FIELDS_RULES_BASE);
 const base=JSON.parse(bytes),full=integrated(bytes),leaf=build(bytes).rules.sv_sale_payment_history.v1;
 const history=full.rules.sv_sale_payment_history;
 assert.deepEqual(leaf.current,leaf.records);
 const read=leaf.records.$saleKey['.read'];
 assert.deepEqual(history,{v1:{$branch:{$saleKey:{'.read':"($branch==='records'||$branch==='current')&&("+read+")",'.write':false}}}});
 const size=x=>Buffer.byteLength(JSON.stringify(x));
 assert.ok(size(full)<=10485760);
 console.log({base:size(base),duplicated:size(base)+size({sv_sale_payment_history:{v1:leaf}})-1,full:size(full)});
 delete full.rules.sv_sale_payment_history;
 assert.deepEqual(full,base);
 assert.throws(()=>integrated(Buffer.concat([bytes,Buffer.from(' ')])),/Referencia/);
});
