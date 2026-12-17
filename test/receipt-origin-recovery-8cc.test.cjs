'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const Session=require('../js/core/purchase-order-receipt-session.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
for(const mode of ['original','absent','otherOrder','hash','reversed','event','stock','unavailable','denied','providerRemoved','cancel','cancelStock','cancelHash','cancelMissingMark','cancelOtherMarked','cancelDuplicate','cancelExtra','cancelSource','cancelKind','oldPending','oldMissing','changedCut','retry','retired'])test('resolve receipt '+mode,async t=>{
 const x=await fixture({received:false,partialTrial:true}),{f,tree}=x;
 const database={app:{options:{databaseURL:'https://demo.invalid'}}},calls=[],slots=new Map();
 const sessionStorage={getItem:k=>slots.get(k)??null,setItem:(k,v)=>slots.set(k,v),removeItem:k=>slots.delete(k)};
 let sent=0,ack;
 let checks=0;
 function open(reload=false){
 const provider=mode==='unavailable'?undefined:async ({operationId,orderKey,uid,cutId})=>{
  checks++;
  if(mode==='retired')f.live(false);
  if(mode==='denied'||(mode==='retry'&&checks===1))throw Error('sin lectura');
  return f.options.readFresh('sv_purchase_receipt_origins/v1/'+operationId);
 };
 const port=Joint.client(async req=>{sent++;const result=await x.sendReceipt(req);ack=result;throw Error('ACK perdido')},provider).create({current:()=>true,actor:f.options.capture(),cutId:reload&&mode==='changedCut'?'other':'fixture-cut'});
 return Session.create({...f.options,...(reload&&mode==='providerRemoved'?{}:port),database,activeDatabase:()=>database,sessionStorage,projectSale:Projection.create(),readFresh:p=>{calls.push(p);return f.options.readFresh(p)}});
 }
 const a=open(),order=tree.sisventas.ordenes.order;
 const h=await a.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:1,unitCost:9,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(order.items[0])}]});
 await assert.rejects(a.commit(h),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 assert.equal(f.writes,1);assert.equal(ack.committed,true);assert.equal(slots.size,1);
 const id=JSON.parse([...slots.values()][0]).operationId,origins=tree.sv_purchase_receipt_origins.v1;
 assert.equal(origins[id].orderKey,'order');
 if(mode==='absent')delete origins[id];
 if(mode==='otherOrder')origins[id].orderKey='order2';
 if(mode==='hash')origins[id].bindingHash='0'.repeat(64);
 if(mode==='reversed')origins[id].reversedBy='foreign';
 if(mode==='event')tree.sisventas.ordenes.order.recepciones[0].items[0].cantidad++;
 if(mode==='stock')delete tree.sisventas.inventario_operativo.product.operaciones[id];

 assert.equal(JSON.parse([...slots.values()][0]).schema,2);
 if(mode.startsWith('old')){
  const [k,v]=[...slots][0];slots.set(k,JSON.stringify({...JSON.parse(v),schema:1}));
  if(mode==='oldMissing')delete origins[id];
 }
 if(mode.startsWith('cancel')){
  const ui=require('./helpers/v4-oc-annul-dom.fixture.cjs').createUI(x);
  ui.fill(await ui.open());await ui.c.submitCancellationDeclaration();
  assert.equal(f.writes,2);assert.equal(origins[id].reversedBy,'ui-annul-1');
  if(mode==='cancelStock')delete tree.sisventas.inventario_operativo.product.operaciones['ui-annul-1'];
  const terminal=tree.sisventas.ordenes.order.anulacionRecepcion;
  if(['cancelMissingMark','cancelOtherMarked'].includes(mode)){
   tree.sisventas.ordenes.order.items.push({productoKey:'other',cantidadOrdenada:1,cantidadRecibida:0});
   terminal.products.push('other');
   tree.sisventas.inventario_operativo.other={operaciones:mode==='cancelOtherMarked'?{'ui-annul-1':terminal.stamp}:{}};
  }
  if(mode==='cancelDuplicate')terminal.products.push('product');
  if(mode==='cancelExtra')terminal.products.push('outsider');
  if(mode==='cancelSource')terminal.sourceKey='other';
  if(mode==='cancelKind')terminal.kind='supplier-return';
  if(mode==='cancelHash')origins[id].eventHash='0'.repeat(64);
 }
 const before=structuredClone(tree),pending=[...slots],writes=f.writes;calls.length=0;
 const reopened=open(true);
 if(mode==='retired'){
  await assert.rejects(reopened.resolve('order'),{code:'SV_OC_RECEIPT_SESSION'});
  assert.deepEqual([...slots],pending);assert.equal(sent,1);assert.deepEqual(tree,before);return;
 }
 const out=await reopened.resolve('order'),ok=['original','oldPending','cancel','cancelOtherMarked'].includes(mode);
 assert.equal(out.status,ok?'committed':'unknown');
 if(!ok){
  assert.deepEqual([...slots],pending);
  if(!['event','stock'].includes(mode))assert.equal(out.reason,'origin');
 }else assert.equal(slots.size,0);
 assert.equal(!!out.reversed,mode==='cancel'||mode==='cancelOtherMarked');
 assert.deepEqual(calls,['sisventas/ordenes/order',...(mode==='event'?[]:['sisventas/inventario_operativo/product']),...(['cancelMissingMark','cancelOtherMarked'].includes(mode)?['sisventas/inventario_operativo/other']:[]),...(ok?['sisventas/config/stockFlow']:[])]);
 assert.equal(checks,['event','stock','changedCut','providerRemoved','unavailable'].includes(mode)?0:1);
 if(mode==='retry'){
  assert.equal((await open(true).resolve('order')).status,'committed');assert.equal(slots.size,0);
 }
 if(['cancel','absent','original'].includes(mode))await checkNotice(out,mode);
 assert.equal(sent,1);assert.equal(f.writes,writes);assert.deepEqual(tree,before);
});

async function checkNotice(out,mode){
 const vm=require('node:vm'),src=require('node:fs').readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
 const from=src.indexOf('  async function resolveReceiptForOrder('),to=src.indexOf('  async function finishReceipt(',from);
 assert.ok(from>=0&&to>from);
 const notes=[];let closed=0;
 const verify=vm.runInNewContext(src.slice(from,to)+'\nverifyOrderReceipt',{
  receiptSession:null,window:{notify:text=>notes.push(text)},state:{activeOrder:{fbKey:'order'}},
  requirePurchaseAction:()=>true,purchaseActionAllowed:()=>true,sameReadContext:()=>true,
  captureReadContext:()=>({}),currentReceiptSession:()=>({resolve:async()=>out}),
  commercialBusy:(_flag,_selector,run)=>run(),closeOrderDetail:()=>closed++
 });
 if(mode==='absent')await assert.rejects(verify(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 else await verify();
 assert.equal(closed,Number(mode!=='absent'));assert.equal(notes.length,1);
 assert.match(notes[0],mode==='absent'?/verificar el origen/:mode==='cancel'?/después se anuló/:/Recepción confirmada/);
}
