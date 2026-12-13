const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixtures}=require('../scripts/v4-recount-canonical.cjs');
const {prepare}=require('../scripts/v4-recount-leaves.cjs');
const {source,summary}=require('../scripts/v4-recount-native.cjs');
test('diez destinos con intención única sin sobrescribir el inventario ni el historial',async()=>{
 const {canonical}=await fixtures(),original=structuredClone(canonical);
 const patch=await prepare(canonical,1),id=patch[source+'/_svReadOperation'];
 assert.deepEqual(canonical,original);
 assert.equal(patch[summary+'/_svReadOperation'],id);
 assert.equal(patch[source+'/ajustesConteo/'+id].fecha,patch[source+'/actualizadoEn']);
 for(const p of [source,summary]){
  assert.equal(patch[p],undefined);
  assert.equal(patch[p+'/ajustesConteo'],undefined);
  assert.equal(patch[p+'/enCompra'],undefined);
  assert.equal(patch[p+'/general'],7);
  assert.equal(patch[p+'/stockFlowRevision'],3);
  assert.equal(patch[p+'/_svReadRevision'],2);
 }
});
test('no arma el recuento si el espejo está desfasado',async()=>{
 const {canonical}=await fixtures();
 canonical.sisventas.compras_resumen.inventario_operativo.p.stockFlowRevision++;
 await assert.rejects(prepare(canonical,1),{code:'ERR_ASSERTION'});
});
