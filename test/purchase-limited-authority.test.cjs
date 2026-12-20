'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const databaseOrigin='https://demo-oc.firebaseio.com';
const authority=()=>({databaseOrigin,receiptExclusion:{schema:1,purpose:'receipt-v3-exclusive',databaseURL:databaseOrigin,issuedAt:Date.now()-1,expiresAt:Date.now()+60000}});
for(const [name,financial,standalone,blocked,partial=false] of [
 ['parcial vinculada con índice vigente',true,false,true,true],
 ['parcial vinculada sin índice',false,false,false,true],
 ['venta con índice vigente',true,false,true],
 ['índice ausente acreditado',false,false,false],
 ['orden sin venta',true,true,false]
])test('Autoridad comercial limitada · '+name,async t=>{
 const f=await create({partial,history:true,financial,standalone,...authority()});
 t.after(()=>f.close());
 const before=f.state(),send=f.receive().then(value=>({value}),error=>({error}));
 const phase=await Promise.race([send,f.reached.then(()=>null)]);
 const checks=f.requests.filter(r=>r.method==='GET'&&r.path==='sisventas/config/stockFlow');
 assert.equal(checks.length,2);
 if(blocked){
  assert.ok(phase?.error,'Se aplicó una recepción que no se puede proyectar');
  assert.equal(phase.error.code,'SV_PURCHASE_APPROVAL_REJECTED');
  for(const key of ['sisventas','sv_client_history','sv_sale_financial_dependencies','sv_purchase_pending','sv_purchase_receipts','sv_purchase_approval_sources'])
   assert.deepEqual(f.state()[key],before[key],key);
  assert.equal(f.sdkWrites.length,1);
  const decision=f.get('sv_purchase_approvals/'+f.operationId);
  assert.equal(decision.status,'rejected');
  assert.equal(phase.error.message,decision.message);
  assert.match(decision.message,/índice financiero/);
  assert.equal((await f.issuer.process(f.operationId)).alreadyProcessed,true);
  assert.equal(f.sdkWrites.length,1);
 }else{
  if(phase?.error)throw phase.error;
  await f.project();
  const result=await send;if(result.error)throw result.error;
  assert.equal(f.get('sv_purchase_receipts/'+f.operationId).committed,true);
  assert.equal(f.get('sv_purchase_pending/'+f.operationId),null);
  const final=f.state(),count=f.sdkWrites.length;
  await f.replay();
  assert.deepEqual(f.state(),final);
  assert.equal(f.sdkWrites.length,count);
  if(partial){
   assert.equal(f.get('sisventas/ordenes/o/items/0/cantidadRecibida'),1);
   assert.equal(f.get('sisventas/inventario_operativo/P/enCompra'),1);
   assert.equal(f.get('sisventas/ventas/s/items/0/costoTotalCompra'),32);
  }
  assert.deepEqual(f.state().sv_sale_financial_dependencies,before.sv_sale_financial_dependencies);
 }
});
for(const change of ['missing','migration'])test('No se autoriza una recepción ante '+change,async t=>{
 let reads=0;
 const options=authority();
 if(change==='missing')delete options.receiptExclusion;
 const f=await create({...options,partial:true,history:true,beforePointRead(path,set){
  if(path==='sisventas/config/stockFlow'&&++reads===2)set(path,{schema:1});
 }});
 t.after(()=>f.close());
 const before=f.state().sisventas;
 const result=await Promise.race([f.receive().then(()=>null,error=>error),f.reached.then(()=>null)]);
 assert.ok(result);
 assert.equal(reads,change==='missing'?0:2);
 for(const k of ['ordenes','ventas','inventario_operativo','compras_resumen'])assert.deepEqual(f.state().sisventas[k],before[k]);
 assert.equal(f.get('sv_purchase_approvals/'+f.operationId),null);
 assert.equal(f.get('sv_purchase_receipts/'+f.operationId),null);
 assert.equal(f.sdkWrites.length,1);
});
