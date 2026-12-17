'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const validate=require('./helpers/ot-adjustments-oracle.cjs');
const model=require('../js/core/stock-clean.v1');
const Patch=require('../js/core/stock-clean-ot-patch.v1');
function sample(values=[['A',2,3]]){
 const stocks={},inventory={},materiales=[],lines=[],absentStocks=new Set();
 for(const [productKey,general,quantity] of values){
  if(general===null)absentStocks.add(productKey);
  const stock={general:general??0,stockFlowRevision:general===null?0:3,_svReadRevision:5};
  stocks[productKey]=general===null?null:stock;inventory[productKey]=stock;
  lines.push({rowKey:String(materiales.length),productKey,quantity});
  materiales.push({productoKey:productKey,vendida:quantity,entregada:0,instalada:0});
 }
 const patch=Patch.build({model,regularizeDelivery:true,absentStocks,operationId:'op',otKey:'ot',
  original:{id:'OT',materiales,stockFlowRevision:1,ventaFbKey:'sale'},inventory,kind:'delivery',lines,
  cutId:'cut',authority:{uid:'user',role:'admin',permissionRevision:2,accessVersion:null},actorName:'User',at:23});
 const path='sisventas/ordenes_trabajo/ot/';
 return {certificate:patch[path+'stockTransition'],receipt:patch[path+'remitosEntrega/op'],stocks,mirrors:structuredClone(stocks)};
}
for(const [g,q,n] of [[5,1,0],[1,1,0],[0,1,1],[null,1,1],[2,3,1],[0.1,0.3,1],[0,1e-15,1]]){
 test('producer '+g+' / '+q,()=>{
  const v=sample([['A',g,q]]),snap=structuredClone(v);
  a.equal(validate(v).adjustments,n);a.deepEqual(v,snap);
 });
}
test('repeated SKU, sparse adjustments, exact decimals',()=>{
 const v=sample([['A',0.1,0.1],['B',2,1],['A',0.1,0.2],['C',null,1]]);
 a.deepEqual(validate(v),{groups:3,adjustments:2});
 a.equal(v.receipt.ajustesStock.find(x=>x.productoKey==='A').regularizado,0.2);
 v.receipt.ajustesStock.reverse();reject(v);
});
function reject(v){a.throws(()=>validate(v),{code:'SV_ADJUSTMENT_REVIEW'});}
test('100 lines',()=>a.equal(validate(sample(Array.from({length:100},(_,i)=>['S'+i,0,1]))).adjustments,100));
for(const [name,change] of Object.entries({
 missing:v=>delete v.stocks.A,partial:v=>v.mirrors.A=null,stale:v=>v.mirrors.A._svReadRevision++,
 foreign:v=>v.receipt.id='other',duplicate:v=>v.receipt.ajustesStock.push(v.receipt.ajustesStock[0]),
 omitted:v=>delete v.receipt.ajustesStock,zero:(_,s)=>s.regularized=0,string:(_,s)=>s.regularized='1',
 missingFlag:(_,s,x)=>delete x.sinRegistro,type:(_,s,x)=>x.sinRegistro=0,
 forged:(_,s,x)=>x.sinRegistro=true,extra:(_,s,x)=>x.extra=0,
 decimal:(_,s,x)=>x.regularizado=1.0000000000000002,
 infinite:(_,s,x)=>x.saldo=Infinity,negative:(_,s,x)=>x.saldo=-1,
 sku:(_,s,x)=>x.productoKey='B',over:(_,s,x)=>{s.regularized=2;x.regularizado=2;},
 revision:(_,s)=>s.afterRevision++,balance:(_,s)=>s.afterGeneral++,
 scale:v=>v.certificate.groups[0].denominator=3,limit:v=>v.certificate.groups[0].denominator=1e16,
 units:(_,s)=>s.beforeGeneral=2**52,qty:v=>v.receipt.items[0].cantidad=2,
 prefix:v=>v.certificate.lines[0].prefix++,count:v=>v.certificate.lineCount=101
}))test('reject '+name,()=>{
 const v=sample();change(v,v.certificate.groups[0].stock,v.receipt.ajustesStock[0]);reject(v);
});
test('zero is not absence despite identical beforeRevision',()=>{
 const v=sample([['A',null,1]]);
 v.stocks.A=v.mirrors.A={general:0,stockFlowRevision:0,_svReadRevision:0};
 reject(v);v.receipt.ajustesStock[0].sinRegistro=false;validate(v);
});
test('no empty array when sufficient',()=>{
 const v=sample([['A',5,1]]);v.receipt.ajustesStock=[];reject(v);
});
test('sparse adjustments must follow group order, not group index',()=>{
 const v=sample([['A',5,1],['B',0,2],['C',1,1],['D',1,2]]);
 a.deepEqual(v.receipt.ajustesStock.map(x=>x.productoKey),['B','D']);
 a.equal(validate(v).adjustments,2);
 v.receipt.ajustesStock[1]=structuredClone(v.receipt.ajustesStock[0]);reject(v);
});
test('exact numerator upper bound',()=>{
 const v=sample([['A',0,2**52-1]]);validate(v);
 a.throws(()=>sample([['A',0,2**52]]),{code:'SV_STOCK_CLEAN_REVIEW'});
});
test('no stock flag inherited from a different contract',()=>{
 const v=sample([['A',null,1]]);v.certificate.groups[0].stock.sourceMissing=true;reject(v);
});
