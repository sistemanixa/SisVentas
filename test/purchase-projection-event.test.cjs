'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Events=require('../cotizador/purchase-projection-event');
const stamp=Date.parse('2026-12-04T12:00:00Z');
test('observación conserva sólo fase, código conocido y estado, sin cuerpo ni error privado',async()=>{
 const {req,options}=fixture(),records=[];options.observe=value=>records.push(value);options.projector.process=async()=>{throw Object.assign(Error('PRIVATE token user payload'),{code:'SV_LABOR_COMMIT_UNCONFIRMED',statusCode:409,svPurchaseProjectionPhase:'commit',secret:'PRIVATE'});};
 await assert.rejects(Events.create(options).handle(req),error=>error.statusCode===503&&error.code==='SV_PURCHASE_EVENT_RETRY'&&!JSON.stringify(error).includes('PRIVATE')&&!error.message.includes('PRIVATE'));
 assert.deepEqual(records,[{phase:'commit',code:'SV_LABOR_COMMIT_UNCONFIRMED',statusCode:409}]);assert(Object.isFrozen(records[0]));
 records.length=0;options.projector.process=async()=>{throw {code:'PRIVATE',statusCode:'PRIVATE',svPurchaseProjectionPhase:'PRIVATE'};};await assert.rejects(Events.create(options).handle(req));assert.deepEqual(records,[{phase:'projection',code:'UNKNOWN',statusCode:503}]);
 options.observe=()=>{throw Error('broken logger');};await assert.rejects(Events.create(options).handle(req),{code:'SV_PURCHASE_EVENT_RETRY'});
});
function fixture(){
  const calls=[],audience='https://receiver.example.invalid',caller='purchase-events@fixture-project.iam.gserviceaccount.com',instance='demo-purchases',source='//firebasedatabase.googleapis.com/projects/_/locations/us-central1/instances/'+instance;
  const claims={email:caller,email_verified:true,iss:'https://accounts.google.com',aud:audience,sub:'123456789',iat:stamp/1000-30,exp:stamp/1000+3600};
  const intent={schema:1,kind:'joint-create',operationId:'operation_fixture',actorUid:'actor',at:stamp,jointKey:'joint',records:{first:{beforeRevision:1,afterRevision:2,sourceIndex:'0'},second:{beforeRevision:1,afterRevision:2,sourceIndex:'1'},joint:{beforeRevision:0,afterRevision:1}}};
  const req={method:'POST',headers:{authorization:'Bearer fixture-oidc','content-type':'application/json','ce-specversion':'1.0','ce-type':'google.firebase.database.ref.v1.created','ce-instance':instance,'ce-source':source,'ce-id':'fixture-event','ce-time':new Date(stamp).toISOString(),'ce-ref':'sv_purchase_changes/operation_fixture'},body:{'@type':'type.googleapis.com/google.events.firebase.database.v1.ReferenceEventData',data:null,delta:intent}};
  const options={enabled:true,audience,caller,instance,source,now:()=>stamp,verifyToken:async(token,received)=>{assert.equal(token,'fixture-oidc');assert.equal(received,audience);return claims;},readEventBody:async(request,limit)=>{assert.equal(limit,Events.MAX_BODY_BYTES);return request.body;},projector:{process:async operationId=>{calls.push(operationId);return {projected:true};}}};
  return {req,options,claims,calls};
}
test('receptor deshabilitado no verifica identidad, lee cuerpo ni proyecta',async()=>{
  const {req,options,calls}=fixture();options.enabled=false;options.verifyToken=()=>{throw Error('No debe llamarse');};options.readEventBody=options.verifyToken;
  await assert.rejects(Events.create(options).handle(req),{statusCode:503});assert.deepEqual(calls,[]);
  await assert.rejects(Events.create().handle(req),{statusCode:503});
});
test('creación oficial autenticada procesa sólo operationId y reconoce replay',async()=>{
  const {req,options,calls}=fixture();
  assert.deepEqual(await Events.create(options).handle(req),{ok:true,status:'projected'});assert.deepEqual(calls,['operation_fixture']);
  options.projector.process=async()=>({alreadyProcessed:true});
  assert.deepEqual(await Events.create(options).handle(req),{ok:true,status:'already_processed'});
});
for(const [name,change]of Object.entries({caller:claims=>{claims.email='another@fixture-project.iam.gserviceaccount.com';},audience:claims=>{claims.aud='https://other.example.invalid';},issuer:claims=>{claims.iss='https://securetoken.google.com/demo';},verified:claims=>{claims.email_verified=false;},expired:claims=>{claims.exp=stamp/1000-1;},future:claims=>{claims.iat=stamp/1000+301;},subject:claims=>{delete claims.sub;}}))test('OIDC rechaza '+name+' sin procesar',async()=>{
  const {req,options,claims,calls}=fixture();change(claims);await assert.rejects(Events.create(options).handle(req),{statusCode:403});assert.deepEqual(calls,[]);
});
for(const [name,change]of Object.entries({source:req=>{req.headers['ce-source']+='-foreign';},instance:req=>{req.headers['ce-instance']='other';},type:req=>{req.headers['ce-type']='google.firebase.database.ref.v1.written';},nested:req=>{req.headers['ce-ref']+='/actorUid';},encoded:req=>{req.headers['ce-ref']='sv_purchase_changes%2Foperation_fixture';},future:req=>{req.headers['ce-time']=new Date(stamp+300001).toISOString();},identity:req=>{delete req.headers['ce-id'];},mismatch:req=>{req.body.delta.operationId='other';},modified:req=>{req.body.data={old:true};},foreign:req=>{req.body.operationId='operation_fixture';}}))test('evento rechaza '+name+' sin procesar',async()=>{
  const {req,options,calls}=fixture();change(req);await assert.rejects(Events.create(options).handle(req),{statusCode:400});assert.deepEqual(calls,[]);
});
test('limita cuerpo declarado y real, método y formato',async()=>{
  for(const [statusCode,change]of [[413,req=>{req.headers['content-length']=String(Events.MAX_BODY_BYTES+1);}],[413,req=>{req.body.delta.actorUid='a'.repeat(Events.MAX_BODY_BYTES);}],[405,req=>{req.method='GET';}],[415,req=>{req.headers['content-type']='application/cloudevents+json';}],[401,req=>{delete req.headers.authorization;}]]){
    const {req,options,calls}=fixture();change(req);await assert.rejects(Events.create(options).handle(req),{statusCode});assert.deepEqual(calls,[]);
  }
});
test('no devuelve éxito ante fallo o respuesta incierta y no filtra errores internos',async()=>{
  const {req,options,calls}=fixture();options.projector.process=async()=>{calls.push('attempt');throw Error('fixture-private-detail');};
  await assert.rejects(Events.create(options).handle(req),error=>error.statusCode===503&&error.code==='SV_PURCHASE_EVENT_RETRY'&&!error.message.includes('fixture-private-detail'));
  assert.deepEqual(calls,['attempt']);options.projector.process=async()=>({});await assert.rejects(Events.create(options).handle(req),{statusCode:503});
});
test('verificador utiliza audiencia explícita y validación criptográfica de la biblioteca',async()=>{
  let received;const verify=Events.googleVerifier({verifyIdToken:async input=>{received=input;return {getPayload:()=>({fixture:true})};}});
  assert.deepEqual(await verify('fixture-oidc','https://receiver.example.invalid'),{fixture:true});assert.deepEqual(received,{idToken:'fixture-oidc',audience:'https://receiver.example.invalid'});
  assert.throws(()=>Events.googleVerifier({}),{statusCode:503});
});
test('audiencia con ruta es exacta: no acepta raíz, otra ruta ni barra final',async()=>{
  const path='/internal/purchase-projection-event';
  for(const configuredPath of ['',path]){
    for(const claimedPath of ['',path,path+'/', '/internal/other']){
      const {req,options,claims,calls}=fixture();
      options.audience+=configuredPath;claims.aud='https://receiver.example.invalid'+claimedPath;
      options.verifyToken=async(token,audience)=>{assert.equal(token,'fixture-oidc');assert.equal(audience,options.audience);return claims;};
      if(configuredPath===claimedPath){await Events.create(options).handle(req);assert.equal(calls.length,1);}
      else {await assert.rejects(Events.create(options).handle(req),{statusCode:403});assert.deepEqual(calls,[]);}
    }
  }
});
