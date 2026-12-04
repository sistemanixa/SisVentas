'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-preparation-cost-plan'),Delta=require('../cotizador/purchase-commercial-delta');
function fixture(){return{sale:{subtotal:100,total:121,iva:21,responsableUid:'original',items:[{cod:'P1',qty:2,punit:50,sub:100,costoTotalCompra:20}]},rate:1000,rows:[{code:'P1',sourceLine:0,needed:2,existing:1,requestedQty:1,method:'exterior',provider:'Provider',providerKey:'provider',agreed:2,unitCostARS:2100}]};}
test('preparation cost retains original stock cost and agreed external currency without touching sale prices',()=>{
 const input=fixture(),before=structuredClone(input),result=Model.plan(input);assert.deepEqual(input,before);assert.equal(result.items[0].costoTotalCompra,2110);assert.equal(result.items[0].costoUnitarioAntesPreparacion,10);assert.equal(result.items[0].monedaCompra,'USD');assert.equal(result.items[0].precioAcordadoCompra,2);assert.equal(result.total,121);assert.equal(result.responsableUid,'original');assert.ok(Delta.sale({saleKey:'sale',before:input.sale,after:result}).length>0);
});
test('excluded lines keep historical costs exactly and a repeated source line is never charged twice',()=>{
 const input=fixture();input.rows[0].purchaseExcluded=true;assert.deepEqual(Model.plan(input).items,input.sale.items);input.rows[0].purchaseExcluded=false;input.rows.push({...input.rows[0]});assert.throws(()=>Model.plan(input));
});
test('received products, changed quantities and invalid costs are rejected',()=>{
 for(const mutate of [v=>v.sale.items[0].cantidadCompraReal=1,v=>v.rows[0].needed=3,v=>v.rows[0].requestedQty=-1,v=>v.rows[0].unitCostARS=NaN,v=>delete v.sale.items[0].costoTotalCompra]){const input=fixture();mutate(input);assert.throws(()=>Model.plan(input));}
});
