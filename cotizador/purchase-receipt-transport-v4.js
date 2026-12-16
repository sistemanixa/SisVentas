'use strict';
const Joint=require('./purchase-receipt-joint-v4');
const marker='sisventas/config/stockFlow';
const route='/v4/purchase/receipt/';
function create({businessAuth,databaseURL,readFresh,atomicCommit,Adapter,Projection,Joint:binding,now=Date.now}){
 if(!databaseURL||typeof businessAuth?.verifyIdToken!=='function'||typeof readFresh!=='function'||
    typeof atomicCommit!=='function'||!Adapter?.create||!Projection?.create||!binding?.digest)
  throw TypeError('Sin transporte condicional completo');
 return async function handle(req,pathname,body){
  if(req.method!=='POST'||![route+'confirm',route+'annul'].includes(pathname))return {status:404,body:{}};
  const action=pathname.slice(route.length);
  const operationId=body?.intent?.operationId;
  if(typeof operationId!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(operationId))return {status:400,body:{}};
  const reply=(status,state)=>({status,body:{action,operationId,status:state}});
  const token=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i);
  if(!token)return reply(401,'rejected');
  let claims;
  try{claims=await businessAuth.verifyIdToken(token[1]);}catch{return reply(401,'rejected');}
  if(!claims?.uid)return reply(401,'rejected');
  if(body.databaseURL!==databaseURL||!body.cutId||Object.keys(body).sort().join(',')!=='cutId,databaseURL,intent')
   return reply(409,'rejected');
  const cutId=body.cutId;
  let dispatched=false,conflict=false;
  const options={Adapter,Projection,Joint:binding,now,authenticatedActor:async()=>({uid:claims.uid,claims}),
   readFresh:async path=>{
    const value=await readFresh(path);
    if(path===marker&&value?.cutId!==cutId)throw Error('Corte retirado');
    return value;
   },
   atomicCommit:async plan=>{
    if(dispatched||plan.operationId!==operationId||plan.preconditions[marker]?.cutId!==cutId)
     throw Error('Plan incompatible');
    dispatched=true;
    try{return await atomicCommit(plan);}
    catch(e){conflict=e?.code==='SV_OC_RECEIPT_CONFLICT';throw e;}
   }};
  try{
   const confirm=action==='confirm'?Joint.create(options):Joint.cancellation(options);
   const result=await confirm(body.intent);
   if(result.operationId!==operationId)return reply(503,'unknown');
   if(action==='annul'&&result.status==='replay')return reply(200,'replay');
   if(dispatched&&(result.committed===true||result.status==='committed'))return reply(200,'committed');
   return reply(503,'unknown');
  }catch(error){
   // After dispatch only a definitive conditional conflict rules out a write.
   if(dispatched)return conflict?reply(409,'rejected'):reply(503,'unknown');
   if(action==='annul'&&body.intent.declaration?.kind==='incorrect-entry'&&
      error?.code==='SV_PURCHASE_ANNUL_REVIEW'&&error.statusCode===409){
    return {status:409,body:{action,operationId,status:'rejected',code:'SV_OC_RECEIPT_ORIGIN_REVIEW'}};
   }
   return reply(409,'rejected');
  }
 };
}
module.exports={create};
