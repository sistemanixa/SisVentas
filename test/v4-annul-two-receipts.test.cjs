'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {createUI}=require('./helpers/v4-oc-annul-dom.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');

async function twice(){
 const x=await fixture({partialTrial:true}),{f,tree}=x;
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const first=tree.sisventas.ordenes.order;
 assert.equal(first.items[0].cantidadRecibida,1);
 const handle=await adapter.prepare({orderKey:'order',expectedRevision:first._svReadRevision,lines:[
  {index:0,quantity:1,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(first.items[0])}
 ]});
 assert.equal((await adapter.commit(handle)).status,'committed');
 const {ordenes,ventas,inventario_operativo}=tree.sisventas;
 assert.equal(f.writes,2);
 assert.equal(inventario_operativo.product.general,12);
 assert.equal(ventas.sale.costoTotal,21);
 assert.equal(ventas.sale.margenPct,79);
 assert.equal(ordenes.order.recepciones.length,2);
 assert.equal(new Set(ordenes.order.recepciones.map(r=>r.id)).size,2);
 return x;
}
test('Dos ingresos de la misma orden se anulan juntos y se conservan ambos comprobantes',async()=>{
 const x=await twice(),ui=createUI(x),view=await ui.open();
 const before=structuredClone(x.tree.sisventas);
 ui.fill(view);
 await ui.c.submitCancellationDeclaration();
 const after=x.tree.sisventas;
 assert.equal(x.f.writes,3);
 assert.equal(after.ordenes.order.estado,'cancelada');
 assert.deepEqual(after.ordenes.order.recepciones,before.ordenes.order.recepciones);
 assert.equal(after.inventario_operativo.product.general,10);
 assert.equal(after.inventario_operativo.product.stockFlowRevision,before.inventario_operativo.product.stockFlowRevision+1);
 assert.deepEqual(after.pagos,before.pagos);
 assert.equal(after.ventas.sale.comisionTotal,8);
 assert.equal(after.ventas.sale.total,100);
});
test('Identificador de comprobante repetido impide la anulación sin modificar ninguna rama',async()=>{
 const x=await twice(),receipts=x.tree.sisventas.ordenes.order.recepciones;
 receipts[1].id=receipts[0].id;
 const before=structuredClone(x.tree);
 const ui=createUI(x),view=await ui.open();
 assert.ok(view);ui.fill(view);await ui.c.submitCancellationDeclaration();
 assert.equal(x.calls,1);
 assert.equal(x.f.writes,2);
 assert.deepEqual(x.tree,before);
});
