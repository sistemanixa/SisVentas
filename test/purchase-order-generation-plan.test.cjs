'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-order-generation-plan');
function fixture(){
 return{list:{fbKey:'list',numero:'LM1',ventaFbKey:'sale',ventaId:'V1',cliente:'Ficticio',items:[{productoKey:'product',codigo:'P1',linea:0,proveedorKey:'provider',cantidadNecesaria:2,incluir:true}]},sim:{version:6,chosen:'remote',complete:true,parameters:{usd:1000},result:{remoteAllocation:[100]},rows:[{key:'product|0|provider',code:'P1',description:'Product',provider:'Provider',providerKey:'provider',productKey:'product',qty:2,needed:2,existing:0,include:true,usd:10,sourceLine:0,baselineUnit:8}],extras:[]},context:{stamp:100,date:'2026-12-04',actor:'admin'}};
}
test('canonical generator freezes provider, exchange rate, logistics and original source line',()=>{
 const f=fixture(),before=structuredClone(f),orders=Model.plan(f.list,f.sim,f.context);assert.deepEqual(f,before);assert.equal(orders.length,1);assert.equal(orders[0].items[0].costoUnitario,10050);assert.equal(orders[0].total,20100);assert.equal(orders[0].items[0].sourceLine,0);assert.equal(orders[0].ventaFbKey,'sale');assert.equal(orders[0].ts,100);
});
test('exterior order reads the exact captured offer and never trusts a simulator URL',()=>{
 const {list,sim,context}=fixture();
 const historicalUrl='  https://proveedor.test/oferta-original  ',alternateUrl='https://proveedor.test/oferta-alternativa';
 Object.assign(list.items[0],{proveedorUrl:historicalUrl,proveedores:[{proveedorKey:'other',url:alternateUrl}]});
 assert.equal(Model.plan(list,sim,context)[0].items[0].proveedorUrl,historicalUrl);
 Object.assign(sim.rows[0],{providerKey:'other',provider:'Otro',providerUrl:'https://sin-verificar.test/ajena'});
 assert.equal(Model.plan(list,sim,context)[0].items[0].proveedorUrl,alternateUrl);
 sim.rows[0].providerKey='none';
 assert.equal(Model.plan(list,sim,context)[0].items[0].proveedorUrl,undefined);
});
test('same provider keeps stock extras separate from sale orders',()=>{
 const f=fixture();f.sim.extras=[{productKey:'extra',code:'P2',description:'Extra',provider:'Provider',providerKey:'provider',qty:1,usd:2,unitCostARS:2000}];
 const orders=Model.plan(f.list,f.sim,f.context);assert.equal(orders.length,2);assert.equal(new Set(orders.map(o=>o.fbKey)).size,2);assert.equal(orders.find(o=>o.origen==='extra_stock').ventaFbKey,'');
});
test('changed quantities or incomplete simulation never produce an order',()=>{
 for(const mutate of [f=>f.sim.rows[0].qty=3,f=>f.sim.complete=false,f=>f.sim.rows[0].usd=NaN,f=>{f.sim.rows[0].providerKey='';f.list.items[0].proveedorKey='';},f=>f.list.fbKey='__proto__']){const f=fixture();mutate(f);assert.throws(()=>Model.plan(f.list,f.sim,f.context));}
});
test('fractional quantities and separate lines of the same product retain their provenance',()=>{
 const f=fixture();f.list.items[0].cantidadNecesaria=.5;f.sim.rows[0].qty=.5;f.sim.rows[0].needed=.5;
 const original=structuredClone(f.list.items[0]),row=structuredClone(f.sim.rows[0]);original.linea=1;row.key='product|1|provider';row.sourceLine=1;f.list.items.push(original);f.sim.rows.push(row);f.sim.result.remoteAllocation=[10,20];
 const order=Model.plan(f.list,f.sim,f.context)[0];assert.deepEqual(order.items.map(i=>i.sourceLine),[0,1]);assert.deepEqual(order.items.map(i=>i.cantidadOrdenada),[.5,.5]);assert.deepEqual(order.items.map(i=>i.costoUnitario),[10020,10040]);
});
test('stale exclusions require a new saved calculation and provider key collisions are rejected',()=>{
 const f=fixture();f.sim.extras=[{productKey:'extra',code:'P2',description:'Extra',provider:'Provider',providerKey:'provider',qty:1,usd:2,unitCostARS:2000,purchaseExcluded:true}];
 assert.throws(()=>Model.plan(f.list,f.sim,f.context),/recalcular/);f.sim.extras[0].qty=0;assert.equal(Model.plan(f.list,f.sim,f.context).length,1);
 f.sim.extras[0].purchaseExcluded=false;f.sim.rows[0].providerKey='provider.one';f.sim.extras[0].providerKey='provider/one';assert.throws(()=>Model.plan(f.list,f.sim,f.context));
});
test('excluding the first row cannot shift another row logistics allocation from900 to100',()=>{
 const f=fixture(),item={...f.list.items[0],productoKey:'second',linea:1},row={...f.sim.rows[0],key:'second|1|provider',productKey:'second',sourceLine:1};f.list.items.push(item);f.sim.rows.push(row);f.sim.result.remoteAllocation=[100,900];f.sim.rows[0].purchaseExcluded=true;
 assert.throws(()=>Model.plan(f.list,f.sim,f.context),/recalcular/);
});
