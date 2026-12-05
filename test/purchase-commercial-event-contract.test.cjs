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

for(const kind of ['joint-split','materialize-split','recover-journal'])test('commercial request authenticated receiver approves '+kind,async()=>{
 const f=fixture('commercial-request');f.req.body.delta.kind=kind;
 const verify=f.options.verifyToken;f.options.verifyToken=async(token,audience)=>{assert.equal(token,'fixture-oidc');assert.equal(audience,f.options.audience);return verify();};
 assert.deepEqual(await Events.create(f.options).handle(f.req),{ok:true,status:'approved'});assert.deepEqual(f.calls,['purchase_example_0001']);
});
for(const [name,mutate,statusCode]of [
 ['unknown kind',f=>{f.req.body.delta.kind='joint-split-unknown';},400],
 ['missing bearer',f=>{delete f.req.headers.authorization;},401],
 ['wrong source',f=>{f.req.headers['ce-source']+='-other';},400],
 ['nested reference',f=>{f.req.headers['ce-ref']+='/input';},400],
 ['prototype field',f=>{f.req.body.delta.input=JSON.parse('{"expectedHash":"'+ 'a'.repeat(64)+'","__proto__":{}}');},400],
 ['deep input',f=>{let child=f.req.body.delta.input;for(let i=0;i<22;i++)child=child.child={};},400]
])test('split receiver rejects '+name+' without issuer calls',async()=>{
 const f=fixture('commercial-request');f.req.body.delta.kind='joint-split';mutate(f);await assert.rejects(Events.create(f.options).handle(f.req),{statusCode});assert.deepEqual(f.calls,[]);
});

for(const contract of ['commercial-request','commercial-commit'])test('technical probe correlation is bounded and does not change '+contract,async()=>{
 for(const status of ['already_processed',contract==='commercial-request'?'approved':'projected']){
 const f=fixture(contract),records=[],id='sv_purchase_probe_fixture_01';f.req.body.delta.operationId=id;f.req.headers['ce-ref']=(contract==='commercial-request'?'sv_purchase_requests/':'sv_purchase_changes/')+id;
 f.options.observe=meta=>records.push(meta);f.options.projector.process=async op=>{f.calls.push(op);return status==='already_processed'?{alreadyProcessed:true}:contract==='commercial-request'?{approved:true}:{projected:true};};
 assert.deepEqual(await Events.create(f.options).handle(f.req),{ok:true,status});assert.deepEqual(f.calls,[id]);assert.deepEqual(records,[{event:'purchase_probe',contract,eventId:'event-fixture',operationId:id,status}]);assert(Object.isFrozen(records[0]));
 f.options.observe=()=>{throw Error('logger unavailable');};assert.deepEqual(await Events.create(f.options).handle(f.req),{ok:true,status});
 }
});
test('normal operations and invalid probes cannot emit successful technical correlation',async()=>{
 for(const id of ['purchase_example_0001','sv_purchase_probe_']){const f=fixture('commercial-request'),records=[];f.req.body.delta.operationId=id;f.req.headers['ce-ref']='sv_purchase_requests/'+id;f.options.observe=meta=>records.push(meta);await Events.create(f.options).handle(f.req);assert.deepEqual(records,[]);}
 const f=fixture('commercial-request'),records=[];f.req.body.delta.operationId='sv_purchase_probe_invalid';f.req.headers['ce-ref']='sv_purchase_requests/sv_purchase_probe_invalid';f.req.body.delta.kind='unknown';f.options.observe=meta=>records.push(meta);await assert.rejects(Events.create(f.options).handle(f.req),{statusCode:400});assert(!records.some(meta=>meta.event==='purchase_probe'));assert.deepEqual(f.calls,[]);
});
