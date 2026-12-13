'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {provisional}=require('../scripts/lib/stock-provisional.cjs');
test('una asignación excedida no aumenta el saldo provisional',()=>{
 const example={general:4,reservado:5,assignments:[6],regularized:true};
 assert.deepEqual(provisional(example),{available:9,held:0,assigned:6,enCompra:0,assignedMismatch:true,regularized:true,needsPhysicalCount:true});
});
test('no incorpora custodia, cantidades en compra ni regularizaciones pasadas',()=>{
 const x={general:0.1,reservado:0.3,receipts:[0.1,0.1],assignments:[0.3],enCompra:12,regularized:true};
 const original=structuredClone(x);assert.equal(provisional(x).available,0.2);assert.deepEqual(x,original);
});
test('cantidades contradictorias requieren revisión',()=>{
 assert.throws(()=>provisional({general:1,receipts:[1]}));
 assert.throws(()=>provisional({general:null}));
});
