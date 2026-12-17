'use strict';
const P=require('./client-account-projection'),M=require('./commercial-pages-model'),Embedded=require('./client-account-embedded'),Own=require('./commercial-ownership'),{assertAccessReady}=require('./user-access');
const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode});
function create({auth,db,enabled=false}){
 const read=async path=>(await db.ref(path).get()).val();
 async function authorize(req){if(!enabled)throw fail(503,'Los comprobantes por cuenta todavía no están habilitados.');if(req.method!=='GET'||new URL(req.url,'http://localhost').searchParams.has('verComo'))throw fail(403,'Volvé a tu cuenta para consultar el comprobante.');const match=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i);if(!match)throw fail(401,'Sesión requerida.');let token;try{token=await auth.verifyIdToken(match[1],true);}catch(_){throw fail(401,'La sesión venció.');}await assertAccessReady(db,token);const profile=await read('sv_chat_roles/'+token.uid),role=profile?.rol,cfg=role?await read('sv_permisos/'+role):null;if(profile?.activo!==true||!Own.moduleAllowed(role,'cuentacorriente',cfg?{[role]:cfg}:{}))throw fail(403,'No tenés acceso a Cuenta corriente.');return{uid:token.uid,token,role,scope:role==='admin'?'all':'u_'+token.uid,permissionDigest:Embedded.digest(cfg)};}
 async function context(req,accountId,path){
  const actor=await authorize(req);
  const config=await read('sv_client_accounts_config');
  const coverage=await read(P.ROOT+'/coverage/'+actor.scope);
  const [account,source]=await Promise.all([read(P.ROOT+'/records/'+actor.scope+'/'+accountId),read(P.ROOT+'/sources/'+path)]);
  if(config?.ready!==true||config.schema!==1||coverage?.ready!==true||coverage.generation!==config.generation||!account||account.generation!==coverage.generation)throw fail(503,'La cuenta todavía no tiene cobertura vigente.');
  if(!source||source.accountId!==accountId||!M.scopes(source.ownerUid).includes(actor.scope))throw fail(403,'Este comprobante no está disponible para tu cuenta.');
  return {actor,coverage,source};
 }
 async function document(req,{actor,coverage},payment,missing){
  let result=Embedded.document(payment.comprobanteAdjunto)||Embedded.document(payment.comprobante);
  if(!result){
   const reference=payment.comprobanteRef||payment.comprobanteAdjunto?.refKey;
   const group=payment.comprobanteCuenta&&(payment.grupoPago||payment.pagoCuentaGrupo),paths=[];
   for(const [id,root] of [[reference,'cobros_adjuntos'],[group,'cobros_cuenta_adjuntos']]){
    if(!id)continue;
    if(!M.key(id))throw fail(422,'La referencia histórica requiere revisión.');
    paths.push('sisventas/'+root+'/'+id);
   }
   for(const path of paths){
    result=Embedded.document(await read(path));
    if(result)break;
   }
  }
  if(!result)throw fail(404,missing);
  const after=await authorize(req),current=await read(P.ROOT+'/coverage/'+actor.scope);
  if(after.uid!==actor.uid||after.role!==actor.role||after.permissionDigest!==actor.permissionDigest||
     current?.generation!==coverage.generation||current?.revision!==coverage.revision)
   throw fail(409,'El acceso o los datos cambiaron. Volvé a abrir la cuenta.');
  return {document:result};
 }
 async function load(req,{accountId,saleKey,token}={}){
  if(!/^[a-f0-9]{64}$/.test(accountId||'')||!M.key(saleKey)||!/^[a-f0-9]{64}$/.test(token||''))throw fail(400,'Referencia de comprobante inválida.');
  const ctx=await context(req,accountId,'sales/'+saleKey);
  const meta=(ctx.source.public.embeddedRecords||[]).find(row=>row.token===token&&row.hasReceipt);
  if(!meta)throw fail(404,'No se encontró el comprobante del movimiento.');
  const original=await read('sisventas/ventas/'+saleKey),payment=original?.pagos?.[meta.index];
  if(!payment||Embedded.digest(payment)!==meta.paymentHash)throw fail(409,'El movimiento cambió. Volvé a abrir la cuenta.');
  return document(req,ctx,payment,'El movimiento tiene una referencia, pero no se encontró su archivo.');
 }
 async function loadPayment(req,{accountId,paymentKey}={}){
  if(!/^[a-f0-9]{64}$/.test(accountId||'')||!M.key(paymentKey))throw fail(400,'Referencia de comprobante inválida.');
  const ctx=await context(req,accountId,'payments/'+paymentKey);
  if(!ctx.source.public.hasReceipt)throw fail(404,'Este movimiento no tiene un comprobante adjunto.');
  const payment=await read('sisventas/pagos/'+paymentKey);if(!payment)throw fail(409,'El movimiento cambió. Volvé a abrir la cuenta.');
  return document(req,ctx,payment,'No se encontró el archivo del comprobante.');
 }
 return{load,loadPayment};
}
module.exports={create};
