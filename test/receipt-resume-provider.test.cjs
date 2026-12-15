'use strict';
const a=require('node:assert/strict'),test=require('node:test'),{create}=require('./helpers/purchase-receipt-interleave.cjs');
const Recovery=require('../cotizador/purchase-receipt-projection-recovery-v4');
const tick=()=>new Promise(setImmediate);
for(const standalone of [true,false])test('Verificar después de reiniciar con evento de proyección retenido '+(standalone?'simple':'vinculada'),{timeout:6000},async t=>{
 const f=await create({standalone,cleanStock:true,loseBusinessAck:true});t.after(()=>f.close());
 const send=f.receive().catch(e=>e);await f.reached;await tick();f.endSession();a.ok((await send) instanceof Error);
 const id=f.operationId,raw=f.get('sisventas'),receipt=f.get('sv_purchase_receipts/'+id);
 a.equal(receipt.committed,true);a.equal(f.get('sv_purchase_pending/'+id),true);
 a.equal(f.get('sv_client_accounts_config/ready'),false);a.equal(f.get('sv_commercial_pages_config/ready'),false);
 a.equal(raw.inventario_operativo.P.general,11);a.equal(raw.inventario_operativo.P.stockFlowRevision,4);
 a.equal(raw.ordenes.o.items[0].costoRealAcumulado,20);
 const engine=Recovery.create({...f.runtime,enabled:true});
 const provider=engine.withIssuer(f.issuer);
 let rid,done;
 const delivered=new Promise(r=>done=r);
 const next=f.reopen(async k=>{rid=k;try{a.equal((await deliver(f,provider,k)).status,"resolved")}finally{done()}});
 const result=next.resolvePending().catch(e=>e);
 await delivered;await tick();
 a.equal(f.get('sv_purchase_approvals/'+rid).committed,true);
 if(f.get('sv_purchase_pending/'+id)!==null){f.endSession();await result;a.fail('Recibo confirmado pero la verificación no retomó la proyección');}
 a.deepEqual(await result,{pending:false,committed:true});a.equal(next.hasPending(),false);
 a.equal(f.get('sv_client_accounts_config/ready'),true);a.equal(f.get('sv_commercial_pages_config/ready'),true);
 a.equal((await provider.process(rid)).alreadyProcessed,true);
 a.equal((await engine.process(id)).alreadyProcessed,true);
 a.deepEqual(f.get('sisventas'),raw);a.deepEqual(f.get('sv_purchase_receipts/'+id),receipt);
 a.equal(f.sdkWrites.length,3);
});

async function deliver(f,projector,id){
 const instance='demo-purchase',source='//firebasedatabase.googleapis.com/projects/demo-local/locations/us-central1/instances/'+instance;
 const audience='https://test.invalid',caller='demo@demo-local.iam.gserviceaccount.com',seconds=Math.floor(Date.now()/1000);
 const event=require('../cotizador/purchase-projection-event').create({enabled:true,contract:'commercial-request',projector,instance,source,caller,audience,
 verifyToken:async token=>{a.equal(token,'fiction');return {email:caller,email_verified:true,aud:audience,iss:'accounts.google.com',sub:'1',exp:seconds+120,iat:seconds}},
 readEventBody:async()=>({data:null,delta:f.get('sv_purchase_requests/'+id)})});
 return event.handle({method:'POST',headers:{authorization:'Bearer fiction','content-type':'application/json','ce-specversion':'1.0','ce-id':'fixture-01','ce-instance':instance,'ce-source':source,'ce-type':'google.firebase.database.ref.v1.created','ce-time':new Date().toISOString(),'ce-ref':'/sv_purchase_requests/'+id}});
}
test('Evento de resolución repetido tras identidad incoherente conserva el recibo y publica una sola vez',async t=>{
 const f=await create({cleanStock:true,standalone:true,loseBusinessAck:true});t.after(()=>f.close());
 const started=f.receive().catch(e=>e);await f.reached;await tick();f.endSession();await started;
 const id=f.operationId,raw=f.get('sisventas'),receipt=f.get('sv_purchase_receipts/'+id);
 const store=Object.create(f.runtime.store);
 let bad=true,rid;
 store.read=async path=>{
  const v=await f.runtime.store.read(path);
  return bad&&path==='sv_purchase_requests/'+id?{...v,actorUid:'another'}:v;
 };
 const engine=Recovery.create({...f.runtime,store,enabled:true}),provider=engine.withIssuer(f.issuer);
 const api=f.reopen(async k=>{rid=k;await deliver(f,provider,k)});
 await a.rejects(api.resolvePending(),e=>e.statusCode===503);
 a.equal(f.get('sv_purchase_approvals/'+rid).committed,true);
 a.equal(f.get('sv_purchase_pending/'+id),true);a.equal(f.get('sv_client_accounts_config/ready'),false);
 a.equal(api.hasPending(),true);a.deepEqual(f.get('sisventas'),raw);
 bad=false;a.equal((await deliver(f,provider,rid)).status,'already_processed');f.emit();
 a.deepEqual(await api.resolvePending(),{pending:false,committed:true});
 a.deepEqual(f.get('sv_purchase_receipts/'+id),receipt);a.deepEqual(f.get('sisventas'),raw);a.equal(f.sdkWrites.length,3);
});
test('Recuperación apagada no admite montaje',()=>{
 const off=Recovery.create({store:{read(){a.fail()}},guard:{run(){a.fail()}},enabled:false});
 a.throws(()=>off.withIssuer({process(){a.fail()}}),{code:'SV_PURCHASE_PROJECTION_PENDING'});
});
