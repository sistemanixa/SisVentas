'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {prepare,changes}=require('../scripts/lib/stock-conversion-rehearsal.cjs');
const {summary}=require('../js/core/operational-read-model');
function fixture(){
 const records={},mirrors={};
 for(let i=0;i<170;i++){
  const k='sku_'+i,row={general:i+1,enCompra:2,costoReferenciaStock:11.125,reservado:3,asignaciones:{venta:{reservado:3}},rendicionesOT:{a:{enReserva:1}},operaciones:{oc:1}};
  if(i%2===0){row._svReadRevision=2;row._svReadOperation='old';}
  records[k]=row;mirrors[k]=summary('inventario_operativo',row);
 }
 return {records,mirrors,expectedKeys:Object.keys(records),cutId:'test'};
}
function apply(s,patch){
 const copy=structuredClone(s);
 for(const [p,value] of Object.entries(patch)){
  const [,domain,sku,f]=p.split('/'),parent=domain==='inventario_operativo'?copy.records[sku]:copy.mirrors;
  if(value===null)delete parent[f];else parent[f]=structuredClone(value);
 }
 return copy;
}
test('ida y vuelta restaura los 170 originales y resúmenes sin duplicar movimientos',()=>{
 const before=fixture(),p=prepare(before),after=apply(before,changes(p,before,'convert'));
 assert.equal(after.records.sku_0.general,3);
 assert.equal(after.mirrors.sku_1.stockFlowRevision,0);
 assert.throws(()=>changes(p,after,'convert'));
 assert.deepEqual(apply(after,changes(p,after,'restore')),before);
});
test('si hubo un movimiento posterior, la restauración completa se detiene',()=>{
 const before=fixture(),p=prepare(before),after=apply(before,p.patch);
 for(const change of [x=>x.records.sku_0.general++,x=>x.mirrors.sku_1.general++,x=>delete x.records.sku_10,x=>x.records.sku_1.operaciones.oc++]){
  const current=structuredClone(after);change(current);assert.throws(()=>changes(p,current,'restore'));
 }
 p.reverse['sisventas/inventario_operativo/sku_0/general']=999;
 assert.throws(()=>changes(p,after,'restore'));
});
