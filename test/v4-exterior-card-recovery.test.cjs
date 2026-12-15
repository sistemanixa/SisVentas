'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const prep=require('../js/modules/exterior-preparation.js');
const src=fs.readFileSync('js/modules/purchase-orders.js','utf8');
const ctx={window:{SVExteriorPreparation:prep,SVPurchaseExteriorCloseMoney:require('../js/core/purchase-exterior-close-money.v1.js')}};
vm.runInNewContext(src.slice(src.indexOf('  function liveSavingsPreview('),src.indexOf('  function purchaseListDates(')),ctx);
function draft(){
 return {version:6,chosen:'onsite',parameters:{tripTotalARS:10,usd:100,payment:'USD',balance:0},rows:[{code:'A',productKey:'A',method:'exterior',providerKey:'p',qty:2,requestedQty:2,existing:0,needed:2,agreed:3,reference:{amount:4,currency:'USD'},localReference:{amount:400,currency:'ARS'}}],extras:[]};
}
test('tarjeta de borrador sin total recupera acordado y gastos sin guardar',()=>{
 const d=draft(),before=structuredClone(d);
 const p=ctx.liveSavingsPreview(d);
 assert.equal(p.result.orderTotal,610);
 assert.equal(ctx.purchaseLocalSavings(p).savingARS,190);
 assert.deepEqual(d,before);
});
test('tarjeta conserva total ya registrado aunque los parámetros difieran',()=>{
 const d={...draft(),complete:true,result:{orderTotal:635}};
 assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(d)).savingARS,165);
});
test('sin gastos confirmados o precio acordado no informa ahorro',()=>{
 for(const key of ['tripTotalARS','agreed']){
  const d=draft();if(key==='agreed')d.rows[0].agreed='';else d.parameters.tripTotalARS='';
  assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(d)).savingARS,null);
 }
});
test('Firebase omite colecciones vacías en borradores con y sin extras',()=>{
 for(const extrasOnly of [true,false]){
  const d=draft();
  if(extrasOnly){d.extras=d.rows;delete d.rows;}else delete d.extras;
  const before=structuredClone(d);
  assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(d)).savingARS,190);
  assert.deepEqual(d,before);
 }
});
test('la tarjeta recupera cantidades elegidas diferentes del pedido original',()=>{
 for(const qty of [1,3]){
  const d=draft();d.rows[0].qty=qty;delete d.rows[0].requestedQty;
  const p=ctx.liveSavingsPreview(d);
  assert.equal(p.rows[0].qty,qty);
  assert.equal(p.result.orderTotal,qty*300+10);
  assert.equal(ctx.purchaseLocalSavings(p).savingARS,qty*100-10);
 }
});
test('la tarjeta usa los mismos centavos que Finalizar con cotización fraccionaria',()=>{
 const d=draft();d.parameters.usd=100.12;d.rows[0].agreed=3.17;
 const p=ctx.liveSavingsPreview(d);
 assert.equal(p.result.orderTotal,644.76);
 assert.equal(p.result.purchaseBreakdown[0].total,644.76);
 assert.equal(ctx.purchaseLocalSavings(p).savingARS,155.24);
});
test('la tarjeta activa muestra ahorro y gastos al abrir, sin reconstruir cerradas ni descartadas',()=>{
 const start=src.indexOf('var sim=cardSimulator||list.simuladorParaguay'),end=src.indexOf('if(needsDraftDetail)content=',start);
 assert.ok(start>0&&end>start);
 const render=vm.runInNewContext('(function(cardSimulator,bucket,statusOnly,list){let content;'+src.slice(start,end)+';return content;})',{
  ...ctx,m:null,balanceFinalizado:()=>false,purchaseListDates:()=>({start:'hoy'}),esc:String,money:String,purchaseSavingsInfo:()=>''});
 const d=draft(),before=structuredClone(d);
 const html=render(d,'active','draft',{});
 assert.match(html,/Total del pedido: 610/);
 assert.match(html,/USD 1,90/);
 assert.match(html,/Gastos <strong>10/);
 assert.doesNotMatch(html,/Por completar/);
 for(const [bucket,status,list] of [['completed','committed',{}],['active','committed',{}],['discarded','discarded',{}],['active','draft',{compraConfirmacion:{}}]]){
  assert.match(render(d,bucket,status,list),/Total por completar/);
 }
 assert.deepEqual(d,before);
});
for(const [qty,requested,expected] of [[2,undefined,2],[undefined,undefined,1],[0,undefined,0],[2,3,3],[3,0,0]]){
 test('reabrir conserva la cantidad del borrador y coincide con la tarjeta '+[qty,requested,expected].join('/'),()=>{
  const d=draft(),row=d.rows[0];
  Object.assign(row,{key:'a',include:true,existing:1});
  if(qty==null)delete row.qty;else row.qty=qty;
  if(requested==null)delete row.requestedQty;else row.requestedQty=requested;
  const original=structuredClone(d);
  const reopened=prep.initialize({rows:[{key:'a',needed:2,qty:2}],saved:d});
  const review=prep.calculateDraft(reopened),card=ctx.liveSavingsPreview(d);
  assert.equal(review.rows[0].qty,expected);
  assert.equal(card.rows[0].qty,expected);
  if(expected>0){
   assert.equal(review.complete,true);
   assert.equal(card.result.orderTotal,expected*300+10);
   assert.equal(card.result.orderTotal,prep.canonicalClosePreview(review,ctx.window.SVPurchaseExteriorCloseMoney).result.orderTotal);
  }
  assert.deepEqual(d,original);
 });
}
