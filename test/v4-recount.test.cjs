'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {plan}=require('../js/core/inventory-count-model.v1');
const cmd={uid:'operador',id:'conteo1',count:4,reason:'Recuento físico',expectedGeneral:2,expectedRevision:5,ts:300};
const old={general:2,enCompra:7,stockFlowRevision:5,costoReferenciaStock:39.123};
test('El recuento avanza una revisión y conserva pendiente y costos, sin crear reservas',()=>{
 const next=plan(old,cmd);
 a.equal(next.general,4);
 a.equal(next.stockFlowRevision,6);
 a.equal(next.enCompra,7);
 a.equal(next.costoReferenciaStock,old.costoReferenciaStock);
 a.equal(Object.hasOwn(next.ajustesConteo.conteo1,'reservadoAlContar'),false);
 a.deepEqual(plan(next,cmd),next);
 a.equal(old.general,2);
});
test('Saldo idéntico después de movimientos, legado y revisiones ausentes requieren recargar',()=>{
 for(const row of [{...old,stockFlowRevision:7},{...old,reservado:0},{general:2},null]){
  a.throws(()=>plan(row,cmd),/stock cambió/);
 }
});
test('Sólo el original ausente admite alta inicial, ni siquiera un cero concurrente',()=>{
 const first={...cmd,expectedGeneral:0,expectedRevision:null};
 a.equal(plan(null,first).stockFlowRevision,1);
 a.throws(()=>plan({general:0,stockFlowRevision:0},first),/stock cambió/);
});
