'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{plan}=require('../scripts/lib/stock-conversion-plan.cjs');
const projection=require('../js/core/operational-read-model');
const source='sisventas/inventario_operativo/p',target='sisventas/compras_resumen/inventario_operativo/p';
function fixture(){
 const p={general:4,reservado:5,enCompra:3,asignaciones:{s:{reservado:6}},regularizacionesOT:{a:{b:1}},costoReferenciaStock:5.125,operaciones:{keep:1},_svReadRevision:6};
 return {records:{p},mirrors:{p:projection.summary('inventario_operativo',p)},cutId:'test',expectedKeys:['p']};
}
test('convierte un saldo provisional y su resumen sin modificar documentos ni costos',()=>{
 const data=fixture(),copy=structuredClone(data),r=plan(data);
 assert.deepEqual(data,copy);assert.equal(r.available,9);assert.equal(r.patch[source+'/asignaciones'],null);
 assert.equal(r.patch[target].general,9);assert.equal(r.patch[target].stockFlowRevision,0);assert.equal(r.patch[target]._svReadRevision,7);
 assert.equal(r.patch[target].costoReferenciaStock,5.125);assert.equal(r.patch[target].enCompra,3);
 assert(!Object.hasOwn(r.patch[target],'reservado'));assert.equal(r.recount[0].assignedMismatch,true);
 assert(Object.keys(r.patch).every(p=>p===target||p.startsWith(source+'/')&&!/operaciones|costoReferenciaStock|enCompra/.test(p)));
 assert.equal(r.readyToPublish,false);
});
test('inicializa la revisión ausente y descuenta custodia una sola vez',()=>{
 const data=fixture();data.mirrors={};delete data.records.p._svReadRevision;
 data.records.p.rendicionesOT={r:{enReserva:2}};
 const r=plan(data);assert.equal(r.available,7);assert.equal(r.patch[target]._svReadRevision,1);
});
test('detiene el plan completo por cobertura, mezcla de formatos o cambio concurrente',()=>{
 for(const mutate of [d=>d.expectedKeys.push('q'),d=>d.mirrors.p.general++,d=>d.records.p.stockFlowRevision=0,d=>d.records.p.rendicionesOT={r:{enReserva:9}},d=>d.records.p.asignaciones='mal']){
  const data=fixture();mutate(data);assert.throws(()=>plan(data));
 }
});
test('una revisión de stock vigente llega hasta el listado sin admitir reservas simultáneas',()=>{
 const p={stockFlowRevision:5,general:4,_svReadRevision:9};
 assert.equal(projection.summary('inventario_operativo',p).stockFlowRevision,5);
 assert.throws(()=>projection.summary('inventario_operativo',{...p,reservado:0}));
});
