'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Events=require('../cotizador/purchase-projection-event');
const Host=require('../cotizador/purchase-receipt-projection-recovery-v4');
const fixture=require('./helpers/purchase-receipt-interleave.cjs');
function event(f){
 const audience='https://receiver.example.invalid',caller='purchase-events@fixture-project.iam.gserviceaccount.com',instance='demo-purchases';
 const source='//firebasedatabase.googleapis.com/projects/_/locations/us-central1/instances/'+instance;
 const req={method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json','ce-specversion':'1.0','ce-type':'google.firebase.database.ref.v1.created','ce-instance':instance,'ce-source':source,'ce-id':'fixture-event','ce-time':new Date().toISOString(),'ce-ref':'sv_purchase_changes/'+f.operationId},body:{data:null,delta:f.get('sv_purchase_changes/'+f.operationId)}};
 const handle=()=>Events.create({contract:'commercial-commit',enabled:true,audience,caller,source,instance,
  projector:Host.create({...f.runtime,enabled:true}),readEventBody:async r=>r.body,
  verifyToken:async()=>({email:caller,email_verified:true,iss:'accounts.google.com',aud:audience,sub:'123',iat:Date.now()/1000,exp:Date.now()/1000+300})}).handle(req);
 return handle;
}
test('event retry projects committed receipt once after transport failure',{timeout:10000},async t=>{
 const f=await fixture.create({history:true,cleanStock:true,failProjection:true,loseProjectionAck:true});
 t.after(()=>f.close());
 const done=f.receive().catch(e=>e);
 await Promise.race([f.reached,done.then(e=>{throw e;})]);
 const deliver=event(f),raw=f.get('sisventas');
 await assert.rejects(Host.create(f.runtime).process(f.operationId));
 await assert.rejects(Host.create({...f.runtime,enabled:true}).recover('unrelated_operation'));
 await assert.rejects(deliver(),{statusCode:503,code:'SV_PURCHASE_EVENT_RETRY'});
 assert.equal(f.get('sv_client_accounts_config/ready'),false);
 assert.equal(f.get('sv_commercial_pages_config/ready'),false);
 assert.equal(f.get('sv_purchase_commercial_active'),f.operationId);
 assert.equal((await deliver()).status,'projected');
 assert.equal(f.projectionAckLost,true);
 assert.equal((await deliver()).status,'already_processed');
 await f.project();
 assert.equal((await done).operationId,f.operationId);
 assert.equal(f.sdkWrites.length,2);
 assert.deepEqual(f.get('sisventas'),raw);
 assert.equal(f.get('sisventas/inventario_operativo/P/general'),11);
 assert.equal(f.get('sv_purchase_commercial_active'),null);
});
