'use strict';
// Sólo laboratorio. Sin red ni montaje. La fuente pertenece al mismo almacén
// exclusivo de los comandos y nunca se construye con datos enviados por la UI.
const I=require('./payment-membership-index');
const H=require('./sale-payment-history-projection');
const {digest}=require('./labor-guard');
const {check,key}=require('./sale-payment-history-invalidation');
const same=(a,b)=>I.canonical(I.normalizeRtdb(a))===I.canonical(I.normalizeRtdb(b));
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
// Límites locales alineados con payment-index-preparation, no límites del servicio.
const limit=8*1024*1024;
const map=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function ticket(actor,body){
 check(actor?.uid&&actor.claims?.uid===actor.uid&&typeof body?.id==='string'&&
  /^[A-Za-z0-9_-]{8,160}$/.test(body.id)&&['registrar','anular'].includes(body.kind));
 return Object.freeze({uid:actor.uid,operationId:body.id,kind:body.kind,requestDigest:digest(body)});
}
function confirmed(receipt,t){
 const result=receipt?.result;
 return receipt?.actorUid===t.uid&&receipt.digest===t.requestDigest&&result?.committed===true&&
  result.ok===true&&Array.isArray(result.links)&&result.links.length>0;
}
// Un corte de laboratorio proporciona TODAS las fuentes en memoria. No pedir
// GET de colecciones a un servidor. La cobertura vigente exige la misma
// revisión en TODAS las parejas records/current, incluso para otras ventas.
function plan(snapshot){
 const {sales,payments,index,previous}=snapshot;
 check(map(previous)&&map(previous.current)&&map(previous.records)&&map(sales)&&map(payments)&&map(index));
 for(const {ventaKey,pagoKey} of snapshot.receipt.result.links){
  key(ventaKey);key(pagoKey);
  check(Object.hasOwn(sales,ventaKey)&&Object.hasOwn(payments,pagoKey)&&
   I.belongsToSale(payments[pagoKey],{...sales[ventaKey],fbKey:ventaKey}));
 }
 const prev=previous.coverage,c=I.validateCoverage(index.coverage);
 check(prev?.schema===1&&prev.ready===true&&prev.generation===c.generation&&prev.matcherHash===c.matcherHash&&
  Number.isSafeInteger(prev.revision)&&prev.revision>0&&Number.isSafeInteger(prev.sequence)&&prev.sequence>=0&&
  prev.sequence<=c.sequence&&prev.saleCount===Object.keys(sales).length&&prev.saleCount>0&&
  Object.keys(previous.current).length===prev.saleCount&&Object.keys(previous.records).length===prev.saleCount);
 check(2*prev.saleCount+1<=18000&&bytes({sales,payments,index,previous})<=limit);
 const already=prev.sequence===c.sequence;
 const next=H.prepare({sales,payments,index,previous})[H.ROOT];
 const patch={};
 for(const id of Object.keys(sales)){
  key(id);
  const before=previous.records[id],marker=previous.current[id];
  check(before?.schema===1&&before.saleKey===id&&before.complete===true&&marker?.complete===true&&
   before.revision===prev.revision&&marker.revision===prev.revision&&
   before.generation===c.generation&&marker.generation===c.generation&&
   before.saleId===sales[id].id&&marker.saleId===sales[id].id&&
   (before.conversionId??null)===(sales[id].conversionId??null)&&
   (marker.conversionId??null)===(sales[id].conversionId??null));
  for(const group of ['records','current']){
   const old=previous[group][id],value=next[group][id],path=H.ROOT+'/'+group+'/'+id;
   if(same({...old,revision:next.coverage.revision},value)){
    if(!already)patch[path+'/revision']=next.coverage.revision;
   }else{
    check(!already);
    patch[path]=value;
   }
  }
 }
 if(already)return null;
 patch[H.ROOT+'/coverage']=next.coverage;
 check(bytes(patch)<=limit);
 return patch;
}
// read y publish deben autenticar al actor con el permiso vigente. read devuelve
// una foto completa, revisada y estable. publish comprueba en UNA decisión la
// misma revisión global, sesión, permiso, recibo propio y ausencia de otro guard.
// Nunca implementar este contrato como una lectura seguida de update libre.
function localSource({readExclusive,commitExclusive}={}){
 if(typeof readExclusive!=='function'||typeof commitExclusive!=='function')throw TypeError('Falta la exclusión de laboratorio.');
 const authorize=(state,t)=>{
  check(state&&typeof state.databaseId==='string'&&state.databaseId&&typeof state.sessionId==='string'&&state.sessionId&&
   Number.isSafeInteger(state.permissionRevision)&&state.permissionRevision>=0&&state.authorized===true&&state.actorUid===t.uid&&
   state.exclusive===true&&state.guard===null&&state.complete===true&&
   Number.isSafeInteger(state.revision)&&state.revision>=0&&state.revision<Number.MAX_SAFE_INTEGER);
  check(confirmed(state.receipt,t));
 };
 return Object.freeze({
  async read(actor,t){
   const image=await readExclusive(actor,t);
   authorize(image,t);
   return structuredClone(image);
  },
  async publish(actor,t,before,patch){
   let decided=false,open=true;
   const expected=before.revision+(patch?1:0);
   try{
    const ack=await commitExclusive(actor,t,state=>{
     check(open&&!decided);
     authorize(state,t);
     check(state.revision===before.revision&&state.databaseId===before.databaseId&&state.sessionId===before.sessionId&&
      state.permissionRevision===before.permissionRevision&&
      same(state.receipt,before.receipt)&&same(state.indexCoverage,before.index.coverage)&&
      same(state.historyCoverage,before.previous.coverage));
     decided=true;
     return patch;
    });
    check(decided&&ack?.committed===Boolean(patch)&&ack.revision===expected);
    return ack;
   }finally{open=false;}
  }
 });
}
function create({commands,source}={}){
 if(source?.kind!=='exclusive-local-v1'||typeof commands?.execute!=='function')throw TypeError('Falta la fuente local exclusiva.');
 const local=localSource(source);
 async function refresh(actor,t,known){
  let committed=known;
  try{
   const snapshot=await local.read(actor,t);
   committed=true;
   const patch=plan(snapshot);
   await local.publish(actor,t,snapshot,patch);
   return {committed:true,operationId:t.operationId,historyStatus:'ready'};
  }catch{
   return committed?{committed:true,operationId:t.operationId,historyStatus:'pending'}:
    {status:'unknown',operationId:t.operationId};
  }
 }
 async function execute(actor,body){
  const who=structuredClone(actor),input=structuredClone(body),t=ticket(who,input);
  let result;
  try{result=await commands.execute(who,input);}
  catch(error){
   if(error.code!=='SV_LABOR_COMMIT_UNCONFIRMED')throw error;
   const proof=await refresh(who,t,false);
   if(!proof.committed)throw error;
   return {...proof,recovered:true};
  }
  if(result?.committed!==true)return result;
  const status=await refresh(who,t,true);
  return {...result,...status};
 }
 function resolve(actor,body){
  const who=structuredClone(actor);
  return refresh(who,ticket(who,body),false);
 }
 // Al reabrir, el proveedor exclusivo recupera su correlación durable. Nunca
 // se acepta un digest de la pantalla ni se vuelve a llamar al emisor.
 if(typeof source.pendingTicket!=='function')return Object.freeze({execute,resolve});
 async function resume(actor){
  const who=structuredClone(actor);
  check(who?.uid&&who.claims?.uid===who.uid);
  const t=await source.pendingTicket(who);
  if(t==null)return {status:'none'};
  check(t.uid===who.uid&&typeof t.operationId==='string'&&/^[A-Za-z0-9_-]{8,160}$/.test(t.operationId)&&
   ['registrar','anular'].includes(t.kind)&&typeof t.requestDigest==='string'&&/^[a-f0-9]{64}$/.test(t.requestDigest));
  return refresh(who,Object.freeze({...t}),false);
 }
 return Object.freeze({execute,resolve,resume});
}
module.exports={create};
