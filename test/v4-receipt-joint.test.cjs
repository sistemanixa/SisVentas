'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {fixture:linked}=require('./purchase-order-sale-projection.test.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const Service=require('../cotizador/purchase-receipt-joint-v4');
async function setup(sale=false,change=()=>{}){
 const f=await fixture(),t=f.tree;
 if(!sale){
  const G=require('../cotizador/sale-delete-target-index');
  const sources=Object.fromEntries(G.roots.map(r=>[r,r==='sisventas/ordenes'?t.sisventas.ordenes:null]));
  const graph=await G.prepare(sources,{generation:'fixture-generation'});
  for(const [path,v] of Object.entries(graph.patch))set(t,path,v);
 }
 if(sale){
  const src=await linked(),marker=t.sisventas.config.stockFlow;
  Object.assign(t,structuredClone(src.state));
  set(t,'sisventas/config/stockFlow',marker);
  for(const c of src.changes){
   const [,domain,key]=c.path.split('/');
   if(domain!=='ventas')set(t,'sisventas/compras_resumen/'+domain+'/'+key,require('../js/core/operational-read-model').summary(domain,c.before));
  }
  f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};
 }
 set(t,'sv_chat_roles/actor',{activo:true,rol:'administrativo'});
 set(t,'sv_permisos/administrativo',{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}});
 set(t,'sv_access_resets/actor',{version:8});
 const options={Adapter,Joint,Projection,readFresh:f.options.readFresh,now:f.options.now,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),atomicCommit:f.options.compareAndUpdate};
 const confirm=Service.create(options);
 const port=Joint.client(async input=>{
  const wire=JSON.parse(JSON.stringify(input));
  a.deepEqual(Object.keys(wire).sort(),['expectedRevision','hash','lines','operationId','orderKey','stamp']);
  change(wire);
  return confirm(wire);
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 return {f,t,adapter,options,run:async()=>adapter.commit(await adapter.prepare(f.request))};
}
for(const sale of [false,true])test('una confirmación, venta '+sale,async()=>{
 const {f,run}=await setup(sale);
 a.equal((await run()).status,'committed');
 a.equal(f.writes,1);
 a.equal(f.tree.sisventas.inventario_operativo.product.general,11);
 if(sale)for(const prefix of ['sisventas/ventas/','sv_sale_delete_relations/','sv_purchase_exterior_source_shapes/'])
  a.ok(Object.keys(f.patches[0]).some(p=>p.startsWith(prefix)));
});
for(const prefix of ['sv_permisos/','sv_access_resets/','sv_chat_roles/','sisventas/config/stockFlow','sisventas/inventario_operativo/','sisventas/ventas/','sv_sale_delete_relations/']){
 test('competencia final '+prefix,async()=>{
  const {f,run,t}=await setup(true);
  let expected;
  f.between(plan=>{
   const path=Object.keys(plan.preconditions).find(k=>k.startsWith(prefix));
   set(t,path,'changed');expected=structuredClone(t);
  });
  await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});
  a.ok(expected);a.deepEqual(t,expected);a.equal(f.writes,0);
 });
}
for(const [name,change] of Object.entries({uid:b=>b.uid='otro',patch:b=>b.patch={},cost:b=>b.lines[0].unitCost++,precision:b=>b.lines[0].quantity=0.001,hash:b=>b.hash='0'.repeat(64)})){
 test('rechaza '+name,async()=>{
  const {f,run}=await setup(false,change);
  await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
 });
}
test('acuse perdido',async()=>{
 const {f,adapter,run}=await setup(true);f.mode('lost');
 await a.rejects(run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await adapter.resolve(f.request.orderKey)).status,'committed');a.equal(f.writes,1);a.equal(f.attempts,1);
});
test('sin puerto no se instala',()=>a.throws(()=>Service.create({readFresh:async()=>null,authenticatedActor:async()=>null,Adapter,Joint,Projection})));
test('sin cobertura de orden aislada no envía',async()=>{
 const {t,f,run}=await setup();
 set(t,require('../cotizador/sale-delete-target-index').ROOT+'/coverage',null);
 await a.rejects(run,{code:'SV_STOCK_WRITE_REJECTED'});a.equal(f.attempts,0);
});
async function reversal(){
 const s=await setup(),{t,f,run,options}=s;
 const receipt=await run();
 t.sv_permisos.administrativo.acciones.ordenes.anularRecepcion=true;
 const orderKey=f.orderKey;
 const body={operationId:'annul1',orderKey,expectedHash:require('../cotizador/sale-financial-dependencies-model').sourceDigest(t.sisventas.ordenes[orderKey]),
  declaration:{kind:'incorrect-entry',reason:'Ingreso duplicado por error',receiptIds:[receipt.operationId],
   quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}};
 return {...s,body,cancel:Service.cancellation({...options,now:()=>300})};
}
test('anulación bajo declaración, acuse perdido y recuperación sin segundo descuento',async()=>{
 const {f,t,body,cancel,options}=await reversal();
 f.mode('lost');
 await a.rejects(cancel(body),/ACK lost/);
 const r=await Service.cancellation(options)(body);
 a.equal(r.status,'replay');a.equal(f.writes,2);
 a.equal(t.sisventas.inventario_operativo.product.general,10);
 a.equal(t.sisventas.compras_resumen.inventario_operativo.product.general,10);
 a.ok(f.patches[1][require('../cotizador/sale-delete-target-index').ROOT+'/coverage']);
});
test('revocación en anulación sin descuento',async()=>{
 const {f,t,body,cancel}=await reversal();
 f.between(()=>{t.sv_permisos.administrativo.acciones.ordenes.anularRecepcion=false;});
 await a.rejects(cancel(body),{code:'SV_OC_RECEIPT_CONFLICT'});
 a.equal(f.writes,1);a.equal(t.sisventas.inventario_operativo.product.general,11);
});
test('declaración no admite cantidades con tres decimales',async()=>{
 const {body,cancel,f}=await reversal();
 body.declaration.quantities[0].quantity=0.001;
 await a.rejects(cancel(body),/Declaración inválida/);a.equal(f.attempts,1);
});
test('acuse incorrecto queda pendiente hasta comprobar el mismo recibo',async()=>{
 const {f,adapter,run}=await setup();f.mode('empty-ack');
 await a.rejects(run,{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.equal((await adapter.resolve(f.orderKey)).status,'committed');a.equal(f.attempts,1);
});
