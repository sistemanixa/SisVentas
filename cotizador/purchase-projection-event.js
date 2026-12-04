'use strict';
const Projector=require('./purchase-relations-projector');
const MAX_BODY_BYTES=64*1024;
const fault=(statusCode,message,code='SV_PURCHASE_EVENT')=>Object.assign(new Error(message),{statusCode,code});
const header=(req,name)=>typeof req.headers?.[name]==='string'?req.headers[name]:'';
function googleVerifier(client){
  if(typeof client?.verifyIdToken!=='function')throw fault(503,'Verificador de identidad no disponible.');
  return async(token,audience)=>(await client.verifyIdToken({idToken:token,audience})).getPayload();
}
function create({enabled=false,projector,verifyToken,audience,caller,instance,source,readEventBody,now=Date.now}={}){
  function configured(){
    if(enabled!==true||typeof projector?.process!=='function'||typeof verifyToken!=='function'||typeof readEventBody!=='function'||typeof audience!=='string'||typeof caller!=='string'||typeof instance!=='string'||typeof source!=='string')throw fault(503,'El receptor de compras no está habilitado.');
    let address;try{address=new URL(audience);}catch{throw fault(503,'La audiencia del receptor no está configurada.');}
    if(address.protocol!=='https:'||address.username||address.password||address.search||address.hash||audience.length>2048||!/^[-a-z0-9.]+@[-a-z0-9.]+\.iam\.gserviceaccount\.com$/.test(caller)||!/^[-a-z0-9]{1,128}$/.test(instance)||!/^\/\/firebasedatabase\.googleapis\.com\/projects\/(?:_|[a-z0-9-]+)\/locations\/[a-z0-9-]+\/instances\/[-a-z0-9]+$/.test(source)||!source.endsWith('/instances/'+instance))throw fault(503,'La identidad del receptor no está configurada.');
  }
  async function handle(req){
    configured();
    if(req.method!=='POST')throw fault(405,'Método no permitido.');
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(header(req,'content-type')))throw fault(415,'Se requiere un evento JSON.');
    const length=header(req,'content-length');
    if(length&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY_BYTES))throw fault(413,'El evento excede el límite admitido.');
    const bearer=header(req,'authorization').match(/^Bearer ([^\s]{1,16384})$/i);
    if(!bearer)throw fault(401,'Entrega autenticada requerida.');
    let identity;try{identity=await verifyToken(bearer[1],audience);}catch{throw fault(401,'La identidad de entrega no es válida.');}
    const seconds=Math.floor(now()/1000);
    if(!identity||identity.email!==caller||identity.email_verified!==true||!['accounts.google.com','https://accounts.google.com'].includes(identity.iss)||identity.aud!==audience||typeof identity.sub!=='string'||!/^\d{1,128}$/.test(identity.sub)||!Number.isFinite(identity.exp)||identity.exp<=seconds||!Number.isFinite(identity.iat)||identity.iat>seconds+300)throw fault(403,'Origen de entrega no autorizado.');
    const eventId=header(req,'ce-id'),eventTime=Date.parse(header(req,'ce-time'));
    if(header(req,'ce-specversion')!=='1.0'||header(req,'ce-type')!=='google.firebase.database.ref.v1.created'||header(req,'ce-instance')!==instance||header(req,'ce-source')!==source||!/^[\x21-\x7e]{1,512}$/.test(eventId)||!Number.isFinite(eventTime)||eventTime>now()+300000)throw fault(400,'La referencia del evento no es válida.');
    const reference=header(req,'ce-ref').match(/^\/?sv_purchase_changes\/([-A-Za-z0-9_]{1,160})$/);
    if(!reference)throw fault(400,'La ruta del evento no está admitida.');
    let payload;try{payload=await readEventBody(req,MAX_BODY_BYTES);}catch(error){if(error?.statusCode===413)throw fault(413,'El evento excede el límite admitido.');throw fault(400,'El evento JSON no es válido.');}
    if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['@type','data','delta'].includes(key))||payload.data!=null||Object.hasOwn(payload,'@type')&&payload['@type']!=='type.googleapis.com/google.events.firebase.database.v1.ReferenceEventData')throw fault(400,'La creación de la intención no es válida.');
    let size;try{size=Buffer.byteLength(JSON.stringify(payload),'utf8');}catch{throw fault(400,'El evento JSON no es válido.');}
    if(size>MAX_BODY_BYTES)throw fault(413,'El evento excede el límite admitido.');
    try{Projector.validateIntent(payload.delta,reference[1]);}catch{throw fault(400,'La intención del evento no es válida.');}
    let result;try{result=await projector.process(reference[1]);}catch{throw fault(503,'La actualización de relaciones sigue pendiente.','SV_PURCHASE_EVENT_RETRY');}
    if(result?.projected===true)return {ok:true,status:'projected'};
    if(result?.alreadyProcessed===true)return {ok:true,status:'already_processed'};
    throw fault(503,'No se pudo confirmar la actualización de relaciones.','SV_PURCHASE_EVENT_RETRY');
  }
  return Object.freeze({handle});
}
module.exports={MAX_BODY_BYTES,googleVerifier,create};
