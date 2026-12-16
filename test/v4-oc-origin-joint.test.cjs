'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Joint=require('../js/core/v4/receipt-joint');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Identity=require('../cotizador/purchase-receipt-identity-v4');
const F=require('../cotizador/sale-financial-dependencies-model');
const review={code:'SV_PURCHASE_ANNUL_REVIEW'};
async function start(inject){
 const x=await fixture({received:false,partialTrial:true}),{f,tree}=x;
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const order=()=>tree.sisventas.ordenes.order;
 async function receive(){
  const h=await adapter.prepare({orderKey:'order',expectedRevision:order()._svReadRevision,lines:[
   {index:0,quantity:1,unitCost:12,provider:'Proveedor',providerKey:'provider',expectedItem:structuredClone(order().items[0])}]});
  a.equal((await adapter.commit(h)).status,'committed');
 }
 if(inject)return inject(x,receive);
 await receive();await receive();
 const receiptIds=order().recepciones.map(r=>r.id);
 const request={orderKey:'order',operationId:'cancel1',expectedHash:F.sourceDigest(order()),declaration:{
  kind:'incorrect-entry',reason:'Carga equivocada',custody:'none-affected',priorEffect:'not-reversed',receiptIds,quantities:[{index:0,quantity:2}]}};
 return {...x,slots:receiptIds.map(Identity.path),cancel:()=>x.ports.sendIntent(request)};
}
test('dos ingresos válidos y un único descuento pese a pérdida de acuse',async()=>{
 const x=await start(),{f,slots,tree}=x;
 a.equal(new Set(slots).size,2);
 const stock=()=>tree.sisventas.inventario_operativo.product.general;
 a.equal(stock(),12);
 for(const [i,p] of slots.entries())a.equal(f.patches[i][p].orderKey,'order');
 f.mode('lost');await a.rejects(x.cancel(),/ACK lost/);
 a.equal(stock(),10);
 for(const p of slots)a.equal(f.patches[2][p].reversedBy,'cancel1');
 const after=structuredClone(tree);
 a.equal((await x.cancel()).status,'replay');
 a.deepEqual(tree,after);a.equal(f.writes,3);
 set(tree,slots[1],null);await a.rejects(x.cancel(),review);
});
for(const change of [null,{orderKey:'other'},{actorUid:'other'},{reversedBy:'earlier'}]){
 test('histórico o identidad divergente '+JSON.stringify(change),async()=>{
  const x=await start(),p=x.slots[1];
  set(x.tree,p,change&&{...await x.read(p),...change});
  const before=structuredClone(x.tree);
  await a.rejects(x.cancel(),review);a.deepEqual(x.tree,before);a.equal(x.f.attempts,2);
 });
}
test('cambio de un OLD de origen entre cálculo y escritura aborta el conjunto',async()=>{
 const x=await start(),p=x.slots[0],before=structuredClone(x.tree.sisventas);
 x.f.between(plan=>{a.equal(plan.preconditions[p].orderKey,'order');set(x.tree,p,{...plan.preconditions[p],reversedBy:'earlier'});});
 await a.rejects(x.cancel(),{code:'SV_OC_RECEIPT_CONFLICT'});
 a.deepEqual(x.tree.sisventas,before);a.equal(x.f.writes,2);
 a.equal((await x.read(x.slots[1])).reversedBy,undefined);
});

test('ID de recepción ocupado por otra orden impide enviar negocio',async()=>{
 await start(async(x,receive)=>{
  const p=Identity.path('fixture-receipt-1');
  set(x.tree,p,{orderKey:'other'});
  const old=structuredClone(x.tree);
  await a.rejects(receive);
  a.equal(x.f.attempts,0);a.deepEqual(x.tree,old);
 });
});
test('origen creado en paralelo impide aplicar aun el primer ingreso',async()=>{
 await start(async(x,receive)=>{
  const before=structuredClone(x.tree.sisventas);
  x.f.between(plan=>{
   const p=Identity.path(plan.operationId);
   a.equal(plan.preconditions[p],null);
   set(x.tree,p,{orderKey:'other'});
  });
  await a.rejects(receive);
  a.equal(x.f.attempts,1);a.equal(x.f.writes,0);a.deepEqual(x.tree.sisventas,before);
 });
});
