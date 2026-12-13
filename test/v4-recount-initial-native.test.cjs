'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../scripts/v4-recount-canonical.cjs'),I=require('../scripts/recount-initial-native.cjs');
test('dos altas independientes para el mismo producto sin cambiar la semilla',async()=>{
 const {canonical}=await C.fixtures(),snapshot=structuredClone(canonical);
 const [a,b]=await Promise.all([1,2].map(n=>I.prepareInitial(canonical,n)));
 assert.notEqual(a.cmd.id,b.cmd.id);
 assert.deepEqual([a.cmd.count,b.cmd.count],[7,6]);
 for(const p of [a,b]){
  assert.equal(Object.keys(p.patch).length,10);
  assert.equal(p.cmd.expectedRevision,null);
  assert.equal(p.cmd.expectedReadOperation,null);
  assert.equal(p.cmd.expectedReadRevision,null);
 }
 assert.deepEqual(canonical,snapshot);
});
test('ausencia real en RTDB y espejo parcial conservan producto y permisos',async()=>{
 const {canonical}=await C.fixtures();
 for(const mirror of [true,false]){
  const db=await I.seed(canonical,mirror);
  assert.equal(db.sisventas.inventario_operativo,undefined);
  assert.equal(db.sisventas.compras_resumen.inventario_operativo._svCoverage.baselineCount,0);
  assert.deepEqual(db.sisventas.compras_resumen.inventario_operativo.p,mirror?canonical.sisventas.compras_resumen.inventario_operativo.p:undefined);
  assert.deepEqual(db.sisventas.productos,canonical.sisventas.productos);
  assert.deepEqual(db.sv_permisos,canonical.sv_permisos);
 }
});
