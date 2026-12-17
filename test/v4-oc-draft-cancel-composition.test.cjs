'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {initial,cancellation,get,seedLinkedSale,assertReversed}=require('./helpers/v4-oc-draft-cancel.fixture.cjs'),flow=require('./helpers/purchase-planned-flow.cjs'),Session=require('../js/core/v4/receipt-annul-session'),F=require('../cotizador/sale-financial-dependencies-model');
const Shape=require('../cotizador/purchase-exterior-source-shape');
test('draft deletion and declared receipt annulment preserve the original two-stage stock/history guarantees',async()=>{
 const {data,origins}=await initial(),x=await flow(data),s=x.state; s.sv_purchase_receipt_origins=origins;await seedLinkedSale(s);
 const before=structuredClone(s.sisventas),api=cancellation(s);
 assert.equal(before.inventario_operativo.product.general,12);assert.equal(before.inventario_operativo.product.enCompra,2);assert.equal(before.ventas.sale.costoTotal,24);
 await x.commit('order-delete',{orderKey:'draft'});assert.equal(x.get('sisventas/ordenes/draft'),null);assert.equal(x.get('sisventas/inventario_operativo/product/enCompra'),0);assert.equal(x.get('sisventas/inventario_operativo/product/general'),12);assert.deepEqual(x.get('sisventas/ordenes/order'),before.ordenes.order);assert.deepEqual(x.get('sisventas/ventas'),before.ventas);assert.deepEqual(x.get('sisventas/pagos'),before.pagos);
 const entries=new Map(),actor={uid:'fixture_admin'},session=()=>Session.create({databaseId:'demo_db',cutId:'fixture-cut',capture:()=>actor,current:a=>a===actor,storage:{getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)},operationId:()=> 'draft-followed-by-annul',now:()=>300,digestText:async text=>crypto.createHash('sha256').update(text).digest('hex'),...api});
 const order=x.get('sisventas/ordenes/order'),body={orderKey:'order',expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto declarado por responsable ficticio',receiptIds:order.recepciones.map(r=>r.id),quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'}};
 assert.equal((await session().submit(body)).status,'committed');assert.equal(x.commits.length,1);assert.equal(api.writes,1);assert.equal(api.calls,1);assert.equal(get(s,'sisventas/inventario_operativo/product/general'),10);assert.equal(get(s,'sisventas/inventario_operativo/product/enCompra'),0);assert.deepEqual(get(s,'sisventas/ordenes/order/items'),order.items);assert.deepEqual(get(s,'sisventas/ordenes/order/recepciones'),order.recepciones);
 assertReversed(s,before,'draft-followed-by-annul',actor.uid);
 assert.deepEqual(get(s,'sisventas/pagos'),before.pagos);assert.equal(entries.size,0);
 assert.equal((await session().resolve('order')).status,'none');assert.equal(api.writes,1);assert.equal(get(s,'sisventas/ordenes/order/anulada'),true);
});
test('received order cannot be deleted as an unreceived draft; no history or financial partial update',async()=>{
 const x=await flow((await initial()).data),before=structuredClone(x.state.sisventas);assert.throws(()=>require('../cotizador/purchase-draft-delete-policy').plan({order:{...x.get('sisventas/ordenes/order'),fbKey:'order'},inventoryByKey:x.get('sisventas/inventario_operativo'),sale:x.get('sisventas/ventas/sale')}),{code:'SV_PURCHASE_DRAFT_DELETE_BLOCKED'});await assert.rejects(x.commit('order-delete',{orderKey:'order'}),{code:'SV_PURCHASE_DELETE_BLOCKED',statusCode:409});assert.equal(x.commits.length,0);assert.deepEqual(x.state.sisventas,before);
});
