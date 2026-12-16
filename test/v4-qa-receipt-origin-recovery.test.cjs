'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
for(const mode of ['intact','missing','foreign','unavailable','no-provider']){
 test('Joint receipt after lost ACK with '+mode+' origin',async()=>{
  const {tree,f,storage,cache,sendReceipt}=await fixture({received:false});
  let sent=0;
  const queries=[];
  function reload(access){
   const readOrigin=async query=>{
    queries.push(structuredClone(query));
    if(access==='unavailable')throw Error('Lectura ficticia interrumpida');
    return f.options.readFresh('sv_purchase_receipt_origins/v1/'+query.operationId);
   };
   const send=async request=>{
    sent++;
    await sendReceipt(request);
    throw Error('ACK perdido después de la escritura');
   };
   const port=Joint.client(send,access==='no-provider'?undefined:readOrigin)
    .create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
   return Adapter.create({...f.options,...port,projectSale:Projection.create(),pendingStorage:storage,databaseId:'demo_db'});
  }
  const item=tree.sisventas.ordenes.order.items[0],ad=reload();
  const handle=await ad.prepare({orderKey:'order',expectedRevision:2,lines:[
   {index:0,quantity:1,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(item)}
  ]});
  await assert.rejects(ad.commit(handle),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  assert.equal(f.writes,1);assert.equal(cache.size,1);
  const slots=tree.sv_purchase_receipt_origins.v1;
  const id=tree.sisventas.ordenes.order.recepciones[0].id;
  assert.equal(slots[id].orderKey,'order');
  const original=structuredClone(tree),pending=structuredClone(cache);
  if(mode==='missing')delete slots[id];
  if(mode==='foreign')slots[id].orderKey='another';
  const before=structuredClone(tree);
  let reply=await reload(mode).resolve('order');
  assert.deepEqual(tree,before);assert.equal(sent,1);assert.equal(f.writes,1);
  assert.equal(reply.status,mode==='intact'?'committed':'unknown');
  if(mode!=='intact'){
   assert.deepEqual(cache,pending);
   slots[id]=structuredClone(original.sv_purchase_receipt_origins.v1[id]);
   reply=await reload().resolve('order');
  }
  assert.equal(reply.status,'committed');assert.equal(reply.operationId,id);assert.equal(reply.recovered,true);
  assert.equal(cache.size,0);assert.equal((await reload().resolve('order')).status,'none');
  assert.deepEqual(tree,original);assert.equal(sent,1);assert.equal(f.writes,1);
  assert.equal(queries.length,['intact','no-provider'].includes(mode)?1:2);
  for(const q of queries)assert.deepEqual(q,{operationId:id,orderKey:'order',uid:'actor',cutId:'fixture-cut'});
 });
}
