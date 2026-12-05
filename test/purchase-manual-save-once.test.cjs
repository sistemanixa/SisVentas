'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./helpers/purchase-manual-node-fixture.cjs');
const created=notes=>notes.some(message=>/^Orden (creada|actualizada)\./.test(message));
function writes(f){return{requests:f.attempts.filter(row=>row.request).length,commits:f.attempts.filter(row=>!row.request).length};}
function assertStockConserved(before,after,quantity){
 assert.deepEqual(after.other,before.other,'another product is untouched');
 for(const field of ['general','reservado','consumido'])assert.equal(after.p[field],before.p[field],field+' is untouched');
 assert.equal(after.p.enCompra,before.p.enCompra+quantity);
}

test('manual double click and a queued save after ACK create one SDK order and one pending-stock increment',async t=>{
 const f=await fixture({holdRequest:true});t.after(()=>f.close());
 const first=f.save(),second=f.save();assert.equal(first,second);assert.equal(f.state.manualSavePending,true);assert.equal(f.button.disabled,true);assert.equal(f.button.getAttribute('aria-busy'),'true');
 await f.until(()=>writes(f).requests===1);f.state.manualItems[0].cantidadOrdenada=99;f.releaseRequest();
 await f.until(()=>writes(f).commits===1&&f.descriptor()?.phase==='projecting');
 assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(created(f.notes),false);assert.equal(f.modal.style.display,'flex');
 const orders=await f.orders();assert.equal(Object.keys(orders).length,1);assert.equal(Object.values(orders)[0].items[0].cantidadOrdenada,2);
 assertStockConserved(f.initialInventory,await f.inventory(),2);
 await f.project();await first;
 assert.equal(f.descriptor(),null);assert.equal(f.modal.style.display,'none');assert.equal(f.state.manualSaveCompleted,true);assert.equal(f.button.disabled,true);
 await f.save();assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(Object.keys(await f.orders()).length,1);
 assertStockConserved(f.initialInventory,await f.inventory(),2);assert.deepEqual(f.legacy,[]);
});

test('an uncertain atomic commit preserves all stock and blocks a second order or a separate inventory retry',async t=>{
 const f=await fixture({rejectCommit:true,failReceipt:true});t.after(()=>f.close());
 await f.save();const pending=f.descriptor();
 assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(await f.orders(),null);assert.deepEqual(await f.inventory(),f.initialInventory);
 assert.equal(pending.phase,'committing');assert.equal(f.root.SVPurchaseCommercial.hasPending(),true);assert.equal(f.state.manualSavePending,false);
 assert.equal(f.button.disabled,true);assert.equal(f.button.getAttribute('aria-busy'),null);assert.equal(f.modal.style.display,'flex');assert.equal(created(f.notes),false);
 assert.match(f.notes.at(-1),/receipt connection unavailable/);
 await f.save();assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(f.descriptor().operationId,pending.operationId);
 f.state.manualItems[0].cantidadOrdenada=9;await f.save();assert.match(f.notes.at(-1),/Primero resolvé/);
 assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(await f.orders(),null);assert.deepEqual(await f.inventory(),f.initialInventory);assert.deepEqual(f.legacy,[]);
});

test('lost initial request ACK announces uncertainty and recovery reuses the same SDK intent without duplicating stock',async t=>{
 const f=await fixture({loseRequestAck:true});t.after(()=>f.close());
 await f.save();const pending=f.descriptor();
 assert.deepEqual(writes(f),{requests:1,commits:0});assert.equal(pending.phase,'request');assert.equal(f.button.disabled,true);
 assert.equal(f.modal.style.display,'flex');assert.equal(created(f.notes),false);assert.match(f.notes.at(-1),/verificar el pedido de guardado/);
 assert.equal(await f.orders(),null);assert.deepEqual(await f.inventory(),f.initialInventory);
 f.options.loseRequestAck=false;const retry=f.save();await f.until(()=>writes(f).commits===1&&f.descriptor()?.phase==='projecting');
 assert.equal(f.descriptor().operationId,pending.operationId);assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(created(f.notes),false);
 await f.project();await retry;
 assert.equal(f.descriptor(),null);assert.equal(Object.keys(await f.orders()).length,1);assertStockConserved(f.initialInventory,await f.inventory(),2);
 assert.equal(f.state.manualSaveCompleted,true);assert.equal(f.button.disabled,true);assert.deepEqual(f.legacy,[]);
});

test('lost business ACK with a real receipt still waits for projection and never writes a second order',async t=>{
 const f=await fixture({loseCommitAck:true});t.after(()=>f.close());const saving=f.save();
 await f.until(()=>writes(f).commits===1&&f.descriptor()?.phase==='projecting');
 assert.deepEqual(writes(f),{requests:1,commits:1});assert.equal(created(f.notes),false);assert.equal(f.modal.style.display,'flex');
 assertStockConserved(f.initialInventory,await f.inventory(),2);
 await f.project();await saving;await f.save();
 assert.equal(Object.keys(await f.orders()).length,1);assert.deepEqual(writes(f),{requests:1,commits:1});assertStockConserved(f.initialInventory,await f.inventory(),2);assert.deepEqual(f.legacy,[]);
});
