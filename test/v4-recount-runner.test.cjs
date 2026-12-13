'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const R=require('../scripts/v4-recount-native.cjs');
const Count=require('../js/core/inventory-count-model.v1');
test('la preparación captura sin confirmar y detecta la revisión obsoleta',async()=>{
 assert.deepEqual(await R.offline(),{prepared:2,clientStaleRejected:true,native:'NOT_RUN'});
});
test('la referencia anterior conserva costos y pendientes sin duplicar historial',async()=>{
 const data=R.seed();
 data.sisventas.inventario_operativo.p.costoReferenciaStock=15.75;
 data.sisventas.compras_resumen.inventario_operativo.p.costoReferenciaStock=15.75;
 const {patch,cmd}=await R.prepare(data,1,1710000000000);
 assert.equal(patch[R.source].costoReferenciaStock,15.75);
 assert.equal(patch[R.summary].costoReferenciaStock,15.75);
 assert.equal(patch[R.summary].enCompra,2);
 assert.deepEqual(Object.keys(Count.plan(patch[R.source],cmd).ajustesConteo),[cmd.id]);
 assert.equal(data.sisventas.inventario_operativo.p.general,5);
});
test('una lectura no confirmada impide emitir el lote',async()=>{
 const initial=R.seed();
 await assert.rejects(R.run({get:async()=>initial.sisventas,
  request:async(p,method)=>{assert.equal(method,'GET');return {status:401};}}),/RECOUNT_READ_NOT_CONFIRMED/);
});
test('un rechazo inicial nunca acredita el caso obsoleto',async()=>{
 const initial=R.seed();let attempts=0;
 await assert.rejects(R.run({get:async()=>initial.sisventas,
  request:async(p,method,patch,uid)=>{
   assert.equal(uid,'uid');
   if(method==='GET')return {status:200,json:async()=>initial.sisventas.inventario_operativo.p};
   assert.equal(method,'PATCH');attempts++;return {status:401};
  }}),/RECOUNT_POSITIVE_NOT_CONFIRMED.*STALE_NOT_RUN/);
 assert.equal(attempts,1);
});
test('un candidato distinto queda fuera del ensayo antes de cargar el emulador',()=>{
 assert.throws(()=>R.verifyFile(__filename),/Candidato distinto/);
});
