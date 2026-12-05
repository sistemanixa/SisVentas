'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Delta=require('../cotizador/purchase-commercial-delta');
const original=()=>({total:121,subtotal:100,iva:true,responsableUid:'original',items:[{cod:'P1',qty:2,punit:50,sub:100,costoTotalCompra:20}],costoTotal:20});
const plan=(before,after)=>Delta.sale({saleKey:'sale',before,after});
test('large approved cost deltas require the explicit internal schema2 limit without relaxing protected sale fields',()=>{
 const before={...original(),items:Array.from({length:600},(_,i)=>({cod:'P'+i,qty:1,punit:1,sub:1,costoTotalCompra:1}))},after=structuredClone(before);after.items.forEach(row=>row.costoTotalCompra=2);
 assert.throws(()=>plan(before,after));assert.equal(Delta.sale({saleKey:'sale',before,after,maxTargets:4096}).length,600);after.iva=false;assert.throws(()=>Delta.sale({saleKey:'sale',before,after,maxTargets:4096}),{code:'SV_PURCHASE_SALE_DELTA'});
});
test('cost correction creates only exact changed leaves and preserves commercial totals',()=>{
  const before=original(),after=structuredClone(before);after.items[0].costoTotalCompra=24;after.costoTotal=24;
  assert.deepEqual(plan(before,after),[{path:'sisventas/ventas/sale/items/0/costoTotalCompra',present:true,value:24},{path:'sisventas/ventas/sale/costoTotal',present:true,value:24}]);
  assert.equal(before.items[0].costoTotalCompra,20);
});
test('sale identity, tax, quantities, prices, item additions and payment changes are rejected',()=>{
  for(const mutate of [s=>s.total=100,s=>s.iva=false,s=>s.responsableUid='other',s=>s.items[0].qty=1,s=>s.items[0].punit=1,s=>s.items.push({...s.items[0]}),s=>s.totalPagado=1,s=>s.comisionHabilitada=true]){
    const before=original(),after=structuredClone(before);mutate(after);assert.throws(()=>plan(before,after),{code:'SV_PURCHASE_SALE_DELTA'});
  }
});
test('same SKU does not authorize moving costs to another line',()=>{
  const before=original();before.items.push({...before.items[0],qty:3});
  const after=structuredClone(before);after.items.reverse();assert.throws(()=>plan(before,after));
});
test('deletion is explicit, no-op emits nothing and malformed costs fail closed',()=>{
  const before=original();before.items[0].costoUnitarioUSD=5;
  const after=structuredClone(before);delete after.items[0].costoUnitarioUSD;
  assert.deepEqual(plan(before,after),[{path:'sisventas/ventas/sale/items/0/costoUnitarioUSD',present:false}]);
  assert.deepEqual(plan(before,before),[]);
  for(const value of [-1,NaN,Infinity,{nested:2}]){const next=structuredClone(before);next.items[0].costoTotalCompra=value;assert.throws(()=>plan(before,next));}
});
