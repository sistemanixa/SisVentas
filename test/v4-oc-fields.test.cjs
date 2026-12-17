'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {leafTrial}=require('./helpers/v4-oc-rtdb-coverage.cjs');
const {get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
for(const kind of ['standalone','linked'])for(const phase of ['receipt','annul']){
 test(kind+' '+phase+' hojas, acuse y servicio',async()=>{
  const c=client({drop:true});
  const f=local({kind,phase,inventoryLeaves:true,verifiedOperator:true,clientFlow:c.clientFlow,lost:true,prepareSeed:install});
  const r=await f.run();a.equal(r.reply.status,200);
  const p='sisventas/inventario_operativo/product',full={...r.patch};
  a.ok(!Object.hasOwn(full,p));a.ok(Object.keys(full).some(k=>k.startsWith(p+'/')));
  for(const k of Object.keys(full))if(k.startsWith(p+'/'))delete full[k];
  full[p]=get(f.tree(),p);
  a.deepEqual(leafTrial(f.before(),full),r.patch);
  a.equal(full[p].general,phase==='annul'?10:kind==='linked'?12:11);
  a.ok(r.patch['sv_purchase_receipt_origins/v1/fixture-receipt-1']);
  const rebuilt={sisventas:f.tree().sisventas};await install(rebuilt);
  if(kind==='linked'){
   rebuilt.sv_sale_financial_dependencies.v1.coverage.revision++;
   a.deepEqual(f.tree().sv_sale_financial_dependencies,wire(rebuilt.sv_sale_financial_dependencies));
   a.deepEqual(f.tree().sv_client_history,wire(rebuilt.sv_client_history));
  }
  a.equal((await c.resolve()).status,'committed');a.equal(c.posts.length,1);a.equal(r.attempts(),1);
 });
 test(kind+' '+phase+' no pierde OLD de campo ajeno',async()=>{
  const f=local({kind,phase,inventoryLeaves:true,verifiedOperator:true,prepareSeed:install,afterAcquire:async()=>{f.tree().sisventas.inventario_operativo.product.extra=1;}});
  const r=await f.run();a.notEqual(r.reply.status,200);a.equal(r.attempts(),0);a.equal(f.tree().sisventas.inventario_operativo.product.extra,1);
 });
}
