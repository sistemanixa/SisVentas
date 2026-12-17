'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const Joint=require('../js/core/v4/receipt-joint');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Session=require('../js/core/purchase-order-receipt-session.v1');
const F=require('../cotizador/sale-financial-dependencies-model');
const text=file=>fs.readFileSync(require.resolve(file),'utf8');
function dismiss(fromHistory){
 const src=text('../js/modules/purchase-orders.js'),events={},modal={style:{display:'flex'},getClientRects:()=>[{}]};
 let focused=0,back=0;
 const ctx={state:{activeOrder:{fbKey:"order"}},cancellationDialog:null,orderDetailHistory:true,orderDetailOrigin:{isConnected:true,focus:o=>{a.equal(o.preventScroll,true);focused++;}},
  document:{getElementById:id=>id==='oc-order-modal'?modal:null},
  window:{addEventListener:(n,f)=>events[n]=f,history:{state:{svPurchaseOrderDetail:'order'},back(){back++;}}}};
 const close=src.slice(src.indexOf('  function closeOrderDetail('),src.indexOf('  async function openOrder('));
 const pop=src.split('\n').find(l=>l.includes("addEventListener('popstate'")&&l.includes('orderDetailHistory'));
 vm.runInNewContext(close+'\n'+pop,ctx);
 if(fromHistory)events.popstate();else a.equal(ctx.closeOrderDetail(),true);
 events.popstate();
 a.equal(modal.style.display,'none');a.equal(focused,1);a.equal(back,fromHistory?0:1);
}
for(const lost of [false,true]){
 test('receipt session after dismiss and popstate, lost='+lost,async()=>{
  const x=await fixture({received:false,partialTrial:true}),{f,tree}=x;
  const database={app:{options:{databaseURL:'https://orders.fixture.invalid/'}}};
  let calls=0;
  function start(available=true){
   const port=Joint.client(async body=>{calls++;const result=await x.sendReceipt(body);if(lost)throw Error('lost');return result;},available?({operationId})=>x.read("sv_purchase_receipt_origins/v1/"+operationId):undefined)
    .create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
   return Session.create({...f.options,...port,projectSale:Projection.create(),database,activeDatabase:()=>database,sessionStorage:x.storage});
  }
  const s=start(),h=await s.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:1,unitCost:12,provider:'Proveedor',providerKey:'provider',expectedItem:structuredClone(tree.sisventas.ordenes.order.items[0])}]});
  if(lost)await a.rejects(s.commit(h),{code:'SV_OC_RECEIPT_UNCONFIRMED'});else a.equal((await s.commit(h)).status,'committed');
  const saved=structuredClone(tree);
  dismiss(lost);a.equal(x.cache.size,Number(lost));
  if(lost){
   const unresolved=await start(false).resolve('order');
   a.equal(unresolved.status,'unknown');a.equal(unresolved.reason,'origin');
   dismiss(false);a.equal(x.cache.size,1);a.equal(calls,1);a.deepEqual(tree,saved);
  }
  a.equal((await start().resolve('order')).status,lost?'committed':'none');
  a.equal((await start().resolve('order')).status,'none');
  a.equal(calls,1);a.equal(f.writes,1);a.deepEqual(tree,saved);
  a.equal(tree.sisventas.inventario_operativo.product.general,11);
 });
 test('annul session retained after dismiss, lost='+lost,async()=>{
  const x=await fixture({partialTrial:true}),o=x.tree.sisventas.ordenes.order;
  if(lost)x.lostAck();
  const submitted=x.createSession().submit({orderKey:'order',expectedHash:F.sourceDigest(o),declaration:{
   kind:'incorrect-entry',reason:'Corrección ficticia',receiptIds:o.recepciones.map(r=>r.id),
   quantities:[{index:0,quantity:o.items[0].cantidadRecibida}],custody:'none-affected',priorEffect:'not-reversed'}});
  if(lost)await a.rejects(submitted,{code:'SV_OC_ANNUL_UNCONFIRMED'});else a.equal((await submitted).status,'committed');
  const saved=structuredClone(x.tree);dismiss(!lost);a.equal(x.cache.size,Number(lost));
  a.equal((await x.createSession().resolve('order')).status,lost?'committed':'none');
  a.equal((await x.createSession().resolve('order')).status,'none');
  a.deepEqual(x.tree,saved);a.equal(x.calls,1);a.equal(x.f.writes,2);
 });
 test('OT custody remount retains return and one write, lost='+lost,async()=>{
  const src=text('./stock-clean-ot-recovery-ui.test.cjs');
  const prefix=src.slice(0,src.indexOf('async function loseReceipt('));
  const make=vm.runInThisContext('(function(require,__dirname){'+prefix+';return fixture;})')(require,__dirname);
  const f=make();if(lost)f.loseNextAck();
  await f.mount(f.initial).otCustodiaConfirmarRecepcion();
  a.equal(f.writes.length,1);a.equal(f.pending.size,Number(lost));
  const saved=structuredClone(f.state),record=structuredClone(saved.get('sisventas/ordenes_trabajo/ot'));
  const reenter=()=>f.mount(record).SVOTLifecycle.resolve(record);
  a.equal((await reenter()).status,lost?'committed':'none');a.equal((await reenter()).status,'none');
  a.deepEqual(f.state,saved);a.equal(f.writes.length,1);a.equal(f.pending.size,0);
  a.equal(record.materiales[0].devuelta,2);a.equal(record.materiales[0].costoUnitario,37);
  a.equal(saved.get('sisventas/inventario_operativo/p').general,7);
 });
}
test('popstate while annul ACK is withheld leaves the same operation pending',async()=>{
 const x=await fixture({partialTrial:true}),o=x.tree.sisventas.ordenes.order;
 x.holdAck();
 const submitted=x.createSession().submit({orderKey:'order',expectedHash:F.sourceDigest(o),declaration:{
  kind:'incorrect-entry',reason:'Corrección ficticia',receiptIds:o.recepciones.map(r=>r.id),
  quantities:[{index:0,quantity:o.items[0].cantidadRecibida}],custody:'none-affected',priorEffect:'not-reversed'}});
 await x.written;
 const saved=structuredClone(x.tree),pending=Array.from(x.cache);
 try{
  dismiss(true);a.equal(pending.length,1);a.deepEqual(Array.from(x.cache),pending);
  a.deepEqual(x.tree,saved);a.equal(x.calls,1);
 }finally{x.releaseAck();}
 a.equal((await submitted).status,'committed');
 a.equal((await x.createSession().resolve('order')).status,'none');
 a.deepEqual(x.tree,saved);a.equal(x.f.writes,2);a.equal(x.calls,1);
});
