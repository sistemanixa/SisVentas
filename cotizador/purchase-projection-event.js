'use strict';
const Projector=require('./purchase-relations-projector');
const MAX_BODY_BYTES=64*1024;
const fault=(statusCode,message,code='SV_PURCHASE_EVENT')=>Object.assign(new Error(message),{statusCode,code});
const header=(req,name)=>typeof req.headers?.[name]==='string'?req.headers[name]:'';
function googleVerifier(client){
  if(typeof client?.verifyIdToken!=='function')throw fault(503,'Verificador de identidad no disponible.');
  return async(token,audience)=>(await client.verifyIdToken({idToken:token,audience})).getPayload();
}
const phases=new Set(['configuration','headers','identity','envelope','body','intent','projection','result','pending','guard','prepare','stage','commit']);
const diagnosticCodes=new Set(['SV_PURCHASE_EVENT','SV_PURCHASE_EVENT_RETRY','SV_PURCHASE_PROJECTION','SV_LABOR_BUSY','SV_CAS_CONFLICT','SV_LABOR_COMMIT_UNCONFIRMED','SV_LABOR_READ_ONLY','SV_LABOR_AUTH_CHANGED','SV_SALE_DELETE_TARGET_INDEX','SV_CLIENT_ACCOUNTS_INCOMPLETE','SV_COMMERCIAL_ACTIVITY_RECONCILE']);
function create({enabled=false,projector,verifyToken,audience,caller,instance,source,readEventBody,now=Date.now,observe,contract='joint'}={}){
  function configured(){
    if(enabled!==true||!['joint','purchase-changes','commercial-request','commercial-commit'].includes(contract)||typeof projector?.process!=='function'||typeof verifyToken!=='function'||typeof readEventBody!=='function'||typeof audience!=='string'||typeof caller!=='string'||typeof instance!=='string'||typeof source!=='string')throw fault(503,'El receptor de compras no está habilitado.');
    let address;try{address=new URL(audience);}catch{throw fault(503,'La audiencia del receptor no está configurada.');}
    if(address.protocol!=='https:'||address.username||address.password||address.search||address.hash||audience.length>2048||!/^[-a-z0-9.]+@[-a-z0-9.]+\.iam\.gserviceaccount\.com$/.test(caller)||!/^[-a-z0-9]{1,128}$/.test(instance)||!/^\/\/firebasedatabase\.googleapis\.com\/projects\/(?:_|[a-z0-9-]+)\/locations\/[a-z0-9-]+\/instances\/[-a-z0-9]+$/.test(source)||!source.endsWith('/instances/'+instance))throw fault(503,'La identidad del receptor no está configurada.');
  }
  async function handle(req){
    let phase='configuration';
    try{
    configured();
    phase='headers';
    if(req.method!=='POST')throw fault(405,'Método no permitido.');
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(header(req,'content-type')))throw fault(415,'Se requiere un evento JSON.');
    const length=header(req,'content-length');
    if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY_BYTES))throw fault(413,'El evento excede el límite admitido.');
    const bearer=header(req,'authorization').match(/^Bearer ([^\s]{1,16384})$/i);
    if(!bearer)throw fault(401,'Entrega autenticada requerida.');
    phase='identity';let identity;try{identity=await verifyToken(bearer[1],audience);}catch{throw fault(401,'La identidad de entrega no es válida.');}
    const seconds=Math.floor(now()/1000);
    if(!identity||identity.email!==caller||identity.email_verified!==true||!['accounts.google.com','https://accounts.google.com'].includes(identity.iss)||identity.aud!==audience||typeof identity.sub!=='string'||!/^\d{1,128}$/.test(identity.sub)||!Number.isFinite(identity.exp)||identity.exp<=seconds||!Number.isFinite(identity.iat)||identity.iat>seconds+300)throw fault(403,'Origen de entrega no autorizado.');
    phase='envelope';const eventId=header(req,'ce-id'),eventTime=Date.parse(header(req,'ce-time'));
    if(header(req,'ce-specversion')!=='1.0'||header(req,'ce-type')!=='google.firebase.database.ref.v1.created'||header(req,'ce-instance')!==instance||header(req,'ce-source')!==source||!/^[\x21-\x7e]{1,512}$/.test(eventId)||!Number.isFinite(eventTime)||eventTime>now()+300000)throw fault(400,'La referencia del evento no es válida.');
    const reference=header(req,'ce-ref').match(contract==='commercial-request'?/^\/?sv_purchase_requests\/([-A-Za-z0-9_]{1,160})$/:/^\/?sv_purchase_changes\/([-A-Za-z0-9_]{1,160})$/);
    if(!reference)throw fault(400,'La ruta del evento no está admitida.');
    phase='body';let payload;try{payload=await readEventBody(req,MAX_BODY_BYTES);}catch(error){if(error?.statusCode===413)throw fault(413,'El evento excede el límite admitido.');throw fault(400,'El evento JSON no es válido.');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['@type','data','delta'].includes(key))||payload.data!=null||Object.hasOwn(payload,'@type')&&payload['@type']!=='type.googleapis.com/google.events.firebase.database.v1.ReferenceEventData')throw fault(400,'La creación de la intención no es válida.');
    let size;try{size=Buffer.byteLength(JSON.stringify(payload),'utf8');}catch{throw fault(400,'El evento JSON no es válido.');}
    if(size>MAX_BODY_BYTES)throw fault(413,'El evento excede el límite admitido.');
    phase='intent';try{if(contract==='joint'||contract==='purchase-changes'&&payload.delta?.schema===1)Projector.validateIntent(payload.delta,reference[1]);else{const validator=require('./purchase-commercial-event-contract');(contract==='commercial-request'?validator.validateRequest:validator.validateIntent)(payload.delta,reference[1]);}}catch{throw fault(400,'La intención del evento no es válida.');}
    phase='projection';let result;try{result=await projector.process(reference[1]);}catch(error){if(phases.has(error?.svPurchaseProjectionPhase))phase=error.svPurchaseProjectionPhase;const wrapped=fault(503,'La actualización de relaciones sigue pendiente.','SV_PURCHASE_EVENT_RETRY');wrapped.projectionDiagnosticCode=diagnosticCodes.has(error?.code)?error.code:'UNKNOWN';wrapped.projectionDiagnosticStatus=Number.isInteger(error?.statusCode)&&error.statusCode>=400&&error.statusCode<=599?error.statusCode:503;throw wrapped;}
    phase='result';
    function success(status){if(/^sv_purchase_probe_[A-Za-z0-9_-]{1,142}$/.test(reference[1])&&typeof observe==='function')try{observe(Object.freeze({event:'purchase_probe',contract,eventId,operationId:reference[1],status}));}catch{}return {ok:true,status};}
    if(contract==='commercial-request'&&result?.approved===true)return success(['rejected','resolved'].includes(result.status)?result.status:'approved');
    if(result?.projected===true)return success('projected');
    if(result?.alreadyProcessed===true)return success('already_processed');
    throw fault(503,'No se pudo confirmar la actualización de relaciones.','SV_PURCHASE_EVENT_RETRY');
    }catch(error){if(typeof observe==='function')try{observe(Object.freeze({phase:phases.has(phase)?phase:'projection',code:error?.projectionDiagnosticCode||(diagnosticCodes.has(error?.code)?error.code:'UNKNOWN'),statusCode:error?.projectionDiagnosticStatus||(Number.isInteger(error?.statusCode)&&error.statusCode>=400&&error.statusCode<=599?error.statusCode:503)}));}catch{}throw error;}
  }
  return Object.freeze({handle});
}
module.exports={MAX_BODY_BYTES,googleVerifier,create};
