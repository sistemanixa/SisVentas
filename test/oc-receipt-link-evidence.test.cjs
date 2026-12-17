'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Browser=require('../js/core/purchase-order-models.v1').create();
const Server=require('../cotizador/purchase-receipt-plan');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
async function sample(){
 const {tree:{sisventas:b}}=await fixture({received:false});
 const order=b.ordenes.order;
 return {operationId:'receipt1',orderKey:'order',order,sale:b.ventas.sale,inventory:b.inventario_operativo,actor:'actor',stamp:200,
  lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(order.items[0])}]};
}
for(const [side,run] of [['client',x=>Browser.plan('receipt',x)],['server',x=>Server.plan(x)]]){
 test(side+' valid linked and standalone',async()=>{
  const x=await sample(),r=await run(x);
  a.equal(r.sale.costoTotal,24);a.equal(r.sale.margenPct,76);a.equal(r.inventory.product.general,12);
  delete x.order.ventaId;delete x.order.ventaFbKey;delete x.sale;
  const s=await run(x);a.ok(!s.sale);a.equal(s.inventory.product.general,12);
 });
 for(const [label,mutate] of Object.entries({
  cancelled:x=>x.order.anulada=true,reversed:x=>x.order.anulacionRecepcion={id:'other'},
  conflictingOrder:x=>x.order.fbKey='other',conflictingAlias:x=>x.order.ventaKey='other',
  wrongSale:x=>x.sale.fbKey='other',otherVisibleId:x=>x.order.ventaId='V01',
  otherOrder:x=>x.sale.ordenesCompraIds=['other'],duplicate:x=>x.sale.ordenesCompraIds=['order','order'],
  voidPayment:x=>x.sale.estadoPago='anulada'
 }))test(side+' blocks '+label,async()=>{
  const x=await sample();mutate(x);const before=structuredClone(x);
  await a.rejects(async()=>run(x),{code:'SV_PURCHASE_RECEIPT_REVIEW'});a.deepEqual(x,before);
 });
}