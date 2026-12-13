'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(process.env.SV_STOCK_SOURCE_ROOT||path.join(__dirname,'..'));
const Adapter=require(path.join(root,'js/core/purchase-order-receipt-adapter.v1')),{fixture}=require(path.join(root,'test/helpers/purchase-order-receipt-persistence.fixture.cjs'));
class Storage{constructor(){this.values=new Map();}getItem(k){return this.values.get(k)??null;}setItem(k,v){this.values.set(k,String(v));}removeItem(k){this.values.delete(k);}}
async function pending(){const f=await fixture(),storage=new Storage(),options={...f.options,pendingStorage:storage,databaseId:'qa-db'},api=Adapter.create(options),handle=await api.prepare(f.request);f.mode('lost');await assert.rejects(api.commit(handle),{code:'SV_OC_RECEIPT_UNCONFIRMED'});return {f,storage,options,handle};}
test('recupera recepción original después de otra recepción real y no exige último marcador operativo',async()=>{
 const p=await pending(),order=p.f.tree.sisventas.ordenes[p.f.orderKey];p.f.mode('ack');
 const other=Adapter.create({...p.options,pendingStorage:new Storage()}),request={...p.f.request,expectedRevision:order._svReadRevision,lines:[{...p.f.request.lines[0],expectedItem:structuredClone(order.items[0])}]};
 const second=await other.prepare(request),result=await other.commit(second);assert.equal(result.status,'committed');assert.notEqual(second.operationId,p.handle.operationId);
 assert.equal(p.f.writes,2);assert.equal(p.f.tree.sisventas.inventario_operativo.product.general,12);
 const before=structuredClone(p.f.tree),recreated=Adapter.create(p.options),resolved=await recreated.resolve(p.f.orderKey);
 assert.equal(resolved.status,'committed');assert.equal(resolved.operationId,p.handle.operationId);assert.equal(p.storage.values.size,0);assert.equal(p.f.attempts,2);assert.deepEqual(p.f.tree,before);
 assert.equal(p.f.tree.sisventas.inventario_operativo.product.stockFlowRevision,3);
});
test('cambiar de orden y fallar lectura de confirmación conserva intención sin reenviar',async()=>{
 const p=await pending(),before=structuredClone(p.f.tree),failing=Adapter.create({...p.options,readFresh:async location=>{if(location==='sisventas/ordenes/'+p.f.orderKey)throw Error('Confirmación ficticia inaccesible');return p.options.readFresh(location);}});
 assert.equal((await failing.resolve('otra-orden')).status,'none');assert.equal(p.storage.values.size,1);
 await assert.rejects(failing.resolve(p.f.orderKey),/Confirmación ficticia inaccesible/);assert.equal(p.storage.values.size,1);assert.equal(p.f.attempts,1);assert.deepEqual(p.f.tree,before);
 const again=Adapter.create(p.options);assert.equal((await again.resolve(p.f.orderKey)).status,'committed');assert.equal(p.storage.values.size,0);assert.equal(p.f.writes,1);assert.equal(p.f.tree.sisventas.inventario_operativo.product.general,11);
});
test('operación posterior no prueba la recepción incierta si falta evidencia del evento original',async()=>{
 const p=await pending(),order=p.f.tree.sisventas.ordenes[p.f.orderKey];order.recepciones[0].id='posterior';order._svReadOperation='posterior';
 const before=structuredClone(p.f.tree),api=Adapter.create(p.options);assert.equal((await api.resolve(p.f.orderKey)).status,'unknown');assert.equal(p.storage.values.size,1);
 await assert.rejects(api.prepare({...p.f.request,expectedRevision:order._svReadRevision}),{code:'SV_OC_RECEIPT_UNCONFIRMED'});assert.equal(p.f.attempts,1);assert.deepEqual(p.f.tree,before);assert.equal(p.f.tree.sisventas.inventario_operativo.product.general,11);
});
