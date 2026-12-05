'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),B=require('../scripts/lib/purchase-approved-direct-v3-rules.cjs');
const file=process.env.SV_PURCHASE_RULES_BASE;
test('la consulta acotada de órdenes agrega sólo su índice y conserva los previos',{skip:!file||!fs.existsSync(file)?'SV_PURCHASE_RULES_BASE requerido':false},()=>{
 const input=JSON.parse(fs.readFileSync(file,'utf8')),before=structuredClone(input),out=B.build(input),indexes=input.rules.sisventas.ordenes['.indexOn'];assert.deepEqual(input,before);
 assert.deepEqual(out.rules.sisventas.ordenes['.indexOn'],[...new Set([...(Array.isArray(indexes)?indexes:typeof indexes==='string'?[indexes]:[]),'listaMaterialesId','numero'])]);
 assert.equal(out.rules.sisventas.ordenes['.indexOn'].filter(field=>field==='listaMaterialesId').length,1);
});
