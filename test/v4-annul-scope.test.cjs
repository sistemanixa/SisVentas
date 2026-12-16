'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Models=require('../js/core/purchase-order-models.v1');
const Annul=require('../js/core/purchase-receipt-annul-model.v1');
const {fixture}=require('./purchase-order-sale-projection.test.cjs');

for(const scenario of ['única','parcial','dos órdenes','corrección posterior']){
 test('Alcance físico de ingreso incorrecto · '+scenario,async t=>{
  const seed=await fixture({partialTrial:true});
  const multi=scenario==='dos órdenes',quantity=multi||scenario==='parcial'?1:2;
  let sale=structuredClone(seed.before),inventory={product:structuredClone(seed.stock)};
  if(multi)sale.ordenesCompraIds=['first','order'];
  async function receive(orderKey,qty,unitCost,stamp){
   const order=structuredClone(seed.order);
   if(multi)order.items[0].cantidadOrdenada=1;
   const plan=await Models.create().plan('receipt',{
    operationId:'receive_'+orderKey,actor:'actor',orderKey,order,inventory,sale,stamp,
    lines:[{...seed.lines[0],expectedItem:structuredClone(order.items[0]),quantity:qty,unitCost}]
   });
   sale=plan.sale;inventory=plan.inventory;
   return plan.order;
  }
  if(multi)await receive('first',1,10,180);
  const order=await receive('order',quantity,12,200);
  if(scenario==='corrección posterior'){
   sale={...sale,costoTotal:30,margenPct:70,items:[{...sale.items[0],costoUnitarioCompra:15,costoTotalCompra:30}]};
  }
  const costs={'única':24,'parcial':19,'dos órdenes':22,'corrección posterior':30};
  assert.equal(sale.costoTotal,costs[scenario]);
  const before=structuredClone({sale,order,inventory});
  const operationId='cancel_order',orderKey='order';
  const {calculation}=Annul.calculate({
   operationId,orderKey,order,inventory,stamp:300,actor:'actor',expectedRevision:order._svReadRevision,
   evidence:{kind:'incorrect-entry',sourceKey:'declaration',orderKey,operationId,receipts:structuredClone(order.recepciones)},
   custody:{orderKey,lines:[{index:0,productKey:'product',delivered:0,installed:0,returnPending:0,damaged:0,missing:0}]}
  });
  assert.deepEqual({sale,order,inventory},before);
  assert.equal(calculation.order.estado,'cancelada');
  assert.equal(calculation.inventory.product.general,multi?11:10);
  assert.equal(calculation.inventory.product.enCompra,0);
  assert.equal(calculation.inventory.product.stockFlowRevision,inventory.product.stockFlowRevision+1);
  assert.deepEqual(calculation.order.recepciones,order.recepciones);
  assert.equal(sale.total,100);assert.equal(sale.pagos[0].monto,35);assert.equal(sale.comisionTotal,8);
  if(multi)assert.ok(sale.recepcionesAplicadas.receive_first);
  t.diagnostic(JSON.stringify({costoAntesAnular:sale.costoTotal,estadoAntesAnular:sale.compraEstado,efectos:Object.keys(calculation),saldo:calculation.inventory.product.general}));
 });
}
