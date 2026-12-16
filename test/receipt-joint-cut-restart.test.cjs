'use strict';
const assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const marker='sisventas/config/stockFlow';
async function run(){
 const {tree,f,storage,cache,sendReceipt}=await fixture({received:false});
 const saved=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 for(const [k,v] of saved.slots)cache.set(k,v);
 Object.assign(tree,saved.tree);
 const m=tree.sisventas.config.stockFlow,mode=saved.mode;
 if(mode==='changed')m.cutId='later';
 if(mode==='off')m.ready=false;
 if(mode==='invalid')m.schema=2;
 if(mode==='missing')delete tree.sisventas.config.stockFlow;
 let sends=0,checks=0;
 const port=Joint.client(async()=>{sends++;throw Error('No reenviar')},async ({operationId})=>{
  if(mode==='during')m.cutId='later';
  return f.options.readFresh('sv_purchase_receipt_origins/v1/'+operationId);
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const ad=Adapter.create({...f.options,...port,projectSale:Projection.create(),pendingStorage:storage,databaseId:'demo_db',
  async readFresh(p){if(p===marker){checks++;if(mode==='denied')throw Error('Sin lectura');}return f.options.readFresh(p)}});
 const out=await ad.resolve('order');
 assert.equal(sends,0);assert.equal(f.writes,0);
 if(mode==='during')saved.tree.sisventas.config.stockFlow.cutId='later';
 assert.deepEqual(JSON.parse(JSON.stringify(tree)),saved.tree);
 process.stdout.write(JSON.stringify({out,checks,slots:[...cache]}));
}
if(require.main===module&&process.argv[2]==='child')run().catch(e=>{console.error(e);process.exitCode=1});
else {
 const {test,before}=require('node:test');
 let snapshot;
 before(async()=>{
  const {tree,f,storage,cache,sendReceipt}=await fixture({received:false});
  const port=Joint.client(async body=>{await sendReceipt(body);throw Error('ACK perdido')})
   .create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
  const ad=Adapter.create({...f.options,...port,projectSale:Projection.create(),pendingStorage:storage,databaseId:'demo_db'});
  const item=tree.sisventas.ordenes.order.items[0];
  const h=await ad.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:1,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(item)}]});
  await assert.rejects(ad.commit(h),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
  assert.equal(f.writes,1);assert.equal(cache.size,1);
  snapshot={tree,slots:[...cache]};
 });
 for(const mode of ['changed','during','missing','off','invalid','denied','intact'])test('Joint restarted with marker '+mode,()=>{
  const result=JSON.parse(require('node:child_process').execFileSync(process.execPath,[__filename,'child'],{input:JSON.stringify({...snapshot,mode}),encoding:'utf8'}));
  assert.equal(result.out.status,mode==='intact'?'committed':'unknown');
  assert.equal(result.out.operationId,JSON.parse(snapshot.slots[0][1]).operationId);
  assert.deepEqual(result.slots,mode==='intact'?[]:snapshot.slots);
  assert.equal(result.checks,1);
 });
}
