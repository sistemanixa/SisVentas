'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{create}=require('./helpers/purchase-receipt-interleave.cjs');
test('Recepción comercial conserva barreras y separa SDK de servicio',async t=>{
 for(const standalone of [true,false]){
  const databaseOrigin='https://purchase-fixture.invalid',issuedAt=Date.now();
  const f=await create({standalone,partial:true,databaseOrigin,receiptExclusion:{schema:1,purpose:'receipt-v3-exclusive',databaseURL:databaseOrigin,issuedAt,expiresAt:issuedAt+120000}});
  try{
   for(const key in f.sdkCounts)f.sdkCounts[key]=0;
   const done=f.visibleReceipt();
   await Promise.race([f.reached,done]);
   a.equal(f.get('sv_purchase_pending/'+f.operationId),true);
   await f.project();
   const {message,result,elapsed,waves}=await done;
   a.equal(result.status,'committed');a.equal(message,'Recepción registrada. Stock y costos actualizados.');
   a.equal(f.get('sv_purchase_pending/'+f.operationId),null);
   a.equal(f.get('sisventas/inventario_operativo/P/enCompra'),1);
   a.deepEqual(f.sdkCounts,{get:1,onValue:3,update:2});
   const count=method=>f.requests.filter(x=>x.method===method).length;
   t.diagnostic(JSON.stringify({standalone,elapsed,waves,sdk:f.sdkCounts,gets:count('GET'),puts:count('PUT'),patches:count('PATCH')}));
   a.ok(waves<=(standalone?54:99));a.equal(count('PATCH'),2);
  }finally{await f.close();}
 }
});