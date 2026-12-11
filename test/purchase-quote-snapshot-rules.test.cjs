'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),Extend=require('../scripts/lib/purchase-quote-snapshot-rules.cjs');
const base=process.env.SV_PURCHASE_QUOTE_RULES_BASE;
test('snapshot Rules reject an unreviewed baseline instead of widening unknown rules',()=>{a.throws(()=>Extend.build(Buffer.from('{"rules":{}}'),{enabled:true}));});
test('snapshot extension retains unrelated grants and every write remains at the existing scalar leaf',{skip:!base},()=>{
 const bytes=fs.readFileSync(base),before=JSON.parse(bytes);a.equal(crypto.createHash('sha256').update(bytes).digest('hex'),Extend.BASE_SHA);a.equal(JSON.stringify(Extend.build(bytes)),bytes.toString());
 const after=Extend.build(bytes,{enabled:true}),changes=[];function diff(x,y,parts=[]){if(typeof x!=='object'||x===null||typeof y!=='object'||y===null){if(x!==y)changes.push(parts);return;}a.deepEqual(Object.keys(x).sort(),Object.keys(y).sort());for(const k of Object.keys(x))diff(x[k],y[k],[...parts,k]);}diff(before,after);
 const expected=['rules/sisventas/listas_materiales/$record/items/$p0/$p1/$p2/.validate','rules/sisventas/listas_materiales/$record/items/$p0/$p1/$p2/.write','rules/sisventas/compras_resumen/listas_materiales/$record/items/$p0/$p1/$p2/.validate','rules/sisventas/compras_resumen/listas_materiales/$record/items/$p0/$p1/$p2/.write','rules/sv_purchase_receipts/$op/proofs/targets/$slot/.validate','rules/sv_purchase_receipts/$op/proofs/preconditions/$slot/.validate','rules/sv_purchase_requests/$op/.read'];
 a.deepEqual(changes.map(parts=>parts.join('/')).sort(),expected.sort());for(const parts of changes)if(parts.at(-1)==='.write')a.equal(parts.length,parts[2]==='compras_resumen'?10:9,'no parent write grant');
 for(const name of ['ventas','pagos','inventario_operativo','ordenes_trabajo'])a.deepEqual(after.rules.sisventas[name],before.rules.sisventas[name]);a.deepEqual(after.rules.sv_permisos,before.rules.sv_permisos);a.deepEqual(after.rules.sv_purchase_receipts.$op['.write'],before.rules.sv_purchase_receipts.$op['.write']);a(Buffer.byteLength(JSON.stringify(after))<=10485760);
});
