'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-receipt-plan');
function input(linked=true){
 const item={productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10,sourceLine:0,sourceSaleQty:2,sourceOriginalUnit:10};
 return {operationId:'receipt1',orderKey:'order',actor:'user',stamp:100,order:{estado:'borrador',items:[item],...(linked?{ventaFbKey:'sale',ventaId:'V1'}:{})},sale:linked?{total:121,iva:true,responsableUid:'other',items:[{cod:'P1',productoKey:'product',qty:2,punit:50,costoUnitarioCompra:10,costoTotalCompra:20}]}:null,inventory:{product:{general:1,reservado:3,enCompra:2,asignaciones:{foreign:{reservado:3,consumido:0,liberado:0}}}},lines:[{index:0,expectedItem:structuredClone(item),quantity:1,unitCost:12.5,provider:'Provider',providerKey:'provider'}]};
}
test('partial receipt reserves only received units and updates original sale cost without touching tax or ownership',()=>{
 const value=input(),before=structuredClone(value),result=Model.plan(value);
 assert.deepEqual(value,before);assert.equal(result.complete,false);assert.equal(result.order.items[0].cantidadRecibida,1);
 assert.equal(result.inventory.product.general,1);assert.equal(result.inventory.product.enCompra,1);assert.equal(result.inventory.product.reservado,4);
 assert.deepEqual(result.inventory.product.asignaciones.foreign,{reservado:3,consumido:0,liberado:0});
 assert.equal(result.sale.costoTotal,22.5);assert.equal(result.sale.total,121);assert.equal(result.sale.iva,true);assert.equal(result.sale.responsableUid,'other');
});
test('stock receipt enters general inventory and never fabricates a sale',()=>{
 const value=input(false),result=Model.plan(value);assert.equal(result.sale,null);assert.equal(result.inventory.product.general,2);assert.equal(result.inventory.product.reservado,3);assert.equal(result.inventory.product.costoReferenciaStock.unit,12.5);
});
test('completion and a second legitimate receipt preserve accumulated actual cost',()=>{
 const first=input(),partial=Model.plan(first),next=input();
 next.operationId='receipt2';next.order=partial.order;next.sale=partial.sale;next.inventory=partial.inventory;next.lines[0].expectedItem=structuredClone(partial.order.items[0]);next.lines[0].unitCost=15;
 const result=Model.plan(next);assert.equal(result.complete,true);assert.equal(result.order.items[0].cantidadRecibida,2);assert.equal(result.sale.costoTotal,27.5);assert.equal(result.inventory.product.enCompra,0);assert.equal(result.inventory.product.asignaciones.sale.reservado,2);
});
test('partial prior markers, insufficient stock, duplicate rows and changed source are rejected before any mutation',()=>{
 for(const change of [v=>v.inventory.product.enCompra=0,v=>v.inventory.product.enCompra='2',v=>v.lines.push({...v.lines[0]}),v=>v.lines[0].expectedItem.codigo='other',v=>v.lines[0].quantity=3,v=>v.sale.recepcionesAplicadas={receipt1:1},v=>v.inventory.product.operaciones={receipt1:1},v=>v.order.recepcionPendiente={id:'other'},v=>delete v.sale,v=>v.sale.items[0].qty=3]){
  const value=input();change(value);const before=structuredClone(value);assert.throws(()=>Model.plan(value));assert.deepEqual(value,before);
 }
});
