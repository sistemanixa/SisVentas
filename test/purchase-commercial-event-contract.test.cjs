'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Events=require('../cotizador/purchase-projection-event'),Fixture=require('./helpers/purchase-approved-protocol-fixture.cjs');
const stamp=Date.parse('2026-12-04T12:00:00Z');
function fixture(contract){
 const f=Fixture({stamp}),operationId=f.approval.operationId,audience='https://receiver.example.invalid',caller='purchase-events@fixture-project.iam.gserviceaccount.com',instance='demo-purchases',source='//firebasedatabase.googleapis.com/projects/_/locations/us-central1/instances/'+instance,calls=[];
 const delta=contract==='commercial-request'?{schema:1,operationId,actorUid:'fixture_admin',role:'admin',permissionRevision:1,kind:'apply-costs',input:{listKey:'list',expectedHash:'a'.repeat(64)}}:{...f.intent,at:stamp};
 const req={method:'POST',headers:{authorization:'Bearer fixture-oidc','content-type':'application/json','ce-specversion':'1.0','ce-type':'google.firebase.database.ref.v1.created','ce-instance':instance,'ce-source':source,'ce-id':'event-fixture','ce-time':new Date(stamp).toISOString(),'ce-ref':(contract==='commercial-request'?'sv_purchase_requests/':'sv_purchase_changes/')+operationId},body:{data:null,delta}};
 const options={enabled:true,contract,audience,caller,instance,source,now:()=>stamp,readEventBody:async req=>req.body,verifyToken:async()=>({email:caller,email_verified:true,iss:'https://accounts.google.com',aud:audience,sub:'123',iat:stamp/1000,exp:stamp/1000+3600}),projector:{process:async id=>{calls.push(id);return contract==='commercial-request'?{approved:true}:{projected:true};}}};
 return{req,options,calls};
}
test('opt-in request and committed-change handlers retain the exact authenticated event envelope and pass only operation ID',async()=>{
 for(const contract of ['commercial-request','commercial-commit']){const f=fixture(contract),result=await Events.create(f.options).handle(f.req);assert.equal(result.status,contract==='commercial-request'?'approved':'projected');assert.deepEqual(f.calls,['purchase_example_0001']);}
});
test('default joint contract cannot accept a commercial request or commercial intent',async()=>{
 for(const contract of ['commercial-request','commercial-commit']){const f=fixture(contract);delete f.options.contract;await assert.rejects(()=>Events.create(f.options).handle(f.req),{statusCode:400});assert.deepEqual(f.calls,[]);}
});
test('wrong namespace, unknown contract and inconsistent request metadata fail before the worker runs',async()=>{
 for(const mutate of [f=>f.req.headers['ce-ref']='sv_purchase_changes/purchase_example_0001',f=>f.req.body.delta.input.expectedHash='bad',f=>f.req.body.delta.role='vendedor',f=>f.options.contract='arbitrary']){const f=fixture('commercial-request');mutate(f);await assert.rejects(()=>Events.create(f.options).handle(f.req));assert.deepEqual(f.calls,[]);}
});
