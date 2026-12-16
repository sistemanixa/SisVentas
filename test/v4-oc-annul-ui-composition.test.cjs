'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const Digest=require('../cotizador/sale-financial-dependencies-model');
const {createUI}=require('./helpers/v4-oc-annul-dom.fixture.cjs');
test('explicit linked-sale UI declaration preserves economics and does not close before the Joint ACK',async()=>{
 const x=await fixture(),order=x.tree.sisventas.ordenes.order;
 const ui=createUI(x),view=await ui.open();assert.ok(view);assert.equal(view.body.querySelector('[data-annul-kind]').value,'');assert.ok(view.body.querySelectorAll('[data-annul-receipt]').every(el=>!el.checked));assert.ok(view.body.querySelectorAll('[data-annul-quantity]').every(el=>el.value===''));
 await ui.c.submitCancellationDeclaration();assert.equal(x.calls,0);assert.deepEqual(x.tree,x.before);ui.fill(view);
 x.holdAck();let done=false;const pending=ui.c.submitCancellationDeclaration().then(()=>{done=true;});await x.written;
 assert.equal(done,false);assert.equal(x.calls,1);assert.equal(x.f.writes,2);assert.equal(x.cache.size,1);
 assert.equal(ui.c.closes,0);assert.equal(ui.c.cancellationDialog,view);assert.equal(ui.notes.some(n=>/confirmada/i.test(n)),false);await ui.c.submitCancellationDeclaration();assert.equal(x.calls,1);
 assert.equal(x.tree.sisventas.inventario_operativo.product.general,10);assert.equal(x.tree.sisventas.compras_resumen.inventario_operativo.product.general,10);
 const expected=structuredClone(x.before.sisventas.ventas),v=expected.sale;
 assert.equal(v.costoTotal,16);
 delete v.recepcionesAplicadas;
 for(const field of ['cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'])delete v.items[0][field];
 Object.assign(v.items[0],{costoUnitarioCompra:7,costoTotalCompra:14});
 Object.assign(v,{costoTotal:14,margenPct:86,compraEstado:'preparacion',_svReadRevision:v._svReadRevision+1,
  _svReadOperation:'ui-annul-1',conciliacionCompraActualizadaEn:300});
 assert.deepEqual(x.tree.sisventas.ventas,expected);assert.deepEqual(x.tree.sisventas.pagos,x.before.sisventas.pagos);assert.deepEqual(x.tree.sisventas.ordenes.order.items,x.before.sisventas.ordenes.order.items);assert.deepEqual(x.tree.sisventas.ordenes.order.recepciones,x.before.sisventas.ordenes.order.recepciones);
 assert.equal(x.request.expectedHash,Digest.sourceDigest(order));assert.equal(x.request.declaration.kind,'incorrect-entry');assert.equal(x.request.declaration.custody,'none-affected');assert.deepEqual(x.request.declaration.quantities,[{index:0,quantity:1}]);
 x.releaseAck();await pending;assert.equal(x.cache.size,0);assert.equal(ui.c.closes,1);assert.match(ui.notes.at(-1),/confirmada/);assert.equal(x.tree.sisventas.ordenes.order.anulada,true);
});
test('linked-sale UI lost ACK is recovered by new UI/Session with the same storage and zero resend',async()=>{
 const x=await fixture(),ui=createUI(x),view=await ui.open();ui.fill(view,{kind:'supplier-return'});x.lostAck();await ui.c.submitCancellationDeclaration();assert.equal(x.calls,1);assert.equal(x.cache.size,1);assert.equal(view.submit.disabled,true);assert.equal(ui.c.closes,0);await ui.c.submitCancellationDeclaration();assert.equal(x.calls,1);
 const reloaded=createUI(x);reloaded.c.commercialSnapshots.clear();await reloaded.c.verifyOrderCancellation();assert.equal(x.calls,1);assert.equal(x.f.writes,2);assert.equal(reloaded.c.closes,1);assert.equal(x.cache.size,0);assert.equal(x.tree.sisventas.inventario_operativo.product.general,10);assert.deepEqual(x.tree.sisventas.ventas,x.before.sisventas.ventas);assert.deepEqual(x.tree.sisventas.pagos,x.before.sisventas.pagos);
});
test('revoking the original annul action after explicit entry leaves linked costs and stock unchanged',async()=>{
 const x=await fixture(),ui=createUI(x),view=await ui.open();ui.fill(view);ui.c.PERMISOS_ROLES.administrativo.acciones.ordenes.anularRecepcion=false;await ui.c.submitCancellationDeclaration();assert.equal(x.calls,0);assert.equal(x.f.writes,1);assert.equal(ui.c.closes,0);assert.deepEqual(x.tree,x.before);
});
