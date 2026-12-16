'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {createUI}=require('./helpers/v4-oc-annul-dom.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
test('recepción vinculada de dos unidades y anulación declarada restauran el costo presupuestado y conservan el comprobante',async()=>{
 const x=await fixture({received:false}),{f,tree}=x;
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const item=tree.sisventas.ordenes.order.items[0];
 const handle=await adapter.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,
  providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(item)}]});
 assert.equal((await adapter.commit(handle)).status,'committed');
 const read=()=>tree.sisventas.inventario_operativo.product;
 assert.equal(read().general,12);
 const order=structuredClone(tree.sisventas.ordenes.order),sale=structuredClone(tree.sisventas.ventas);
 assert.equal(order.totalRealRecibido,24);
 const ui=createUI(x),view=await ui.open();
 ui.fill(view);await ui.c.submitCancellationDeclaration();
 assert.equal(x.calls,1);assert.equal(f.writes,2);assert.equal(read().general,10);
 assert.equal(tree.sisventas.compras_resumen.inventario_operativo.product.general,10);
 const expected=structuredClone(sale),v=expected.sale,line=v.items[0];
 assert.equal(v.costoTotal,24);
 for(const name of ['cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'])delete line[name];
 delete v.recepcionesAplicadas;
 Object.assign(line,{costoTotalCompra:14,costoUnitarioCompra:7});
 Object.assign(v,{costoTotal:14,margenPct:86,compraEstado:'preparacion',_svReadRevision:v._svReadRevision+1,
  _svReadOperation:'ui-annul-1',conciliacionCompraActualizadaEn:300});
 assert.deepEqual(tree.sisventas.ventas,expected);
 assert.deepEqual(tree.sisventas.ordenes.order.recepciones,order.recepciones);
 assert.equal(tree.sisventas.ordenes.order.totalRealRecibido,24);
 assert.equal(x.cache.size,0);
});
