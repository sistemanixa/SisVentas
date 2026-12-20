(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.SVAdminDeleteControllerV4=factory();
})(globalThis,function(){
 'use strict';
 // El transporte y la sesión los aporta el anfitrión. Nunca se descubre un SDK o URL.
 function requireState(value,code='INPUT'){
  if(!value)throw Object.assign(Error('Revisá la solicitud de baja administrativa.'),{code:'SV_DELETE_'+code});
 }
 const key=v=>typeof v==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
 const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys;
 function ticket(o){
  requireState(uuid(o?.id)&&hash(o.reviewHash),'TICKET');
  return Object.freeze({id:o.id,reviewHash:o.reviewHash});
 }
 const matches=(a,b)=>a.id===b.id&&a.reviewHash===b.reviewHash;
 function input(o){
  requireState(exact(o,'reverseSales,target')&&Array.isArray(o.reverseSales));
  const target=o.target,reverseSales=[...o.reverseSales];
  requireState(reverseSales.every(key)&&new Set(reverseSales).size===reverseSales.length);
  switch(target?.scope){
   case 'venta':
    requireState(exact(target,'saleKey,scope')&&key(target.saleKey)&&reverseSales.every(id=>id===target.saleKey));break;
   case 'domicilio':
    requireState(exact(target,'clientKey,groupKey,scope')&&key(target.clientKey)&&key(target.groupKey));break;
   case 'grupo':requireState(exact(target,'groupKey,scope')&&key(target.groupKey));break;
   default:requireState(false);
  }
  return Object.freeze({target:Object.freeze({...target}),reverseSales:Object.freeze(reverseSales)});
 }
 const countKeys='agenda,clientes,cobros_adjuntos,cobros_cuenta_adjuntos,cobros_grupos,credenciales,domicilios,ordenes_trabajo,pagos,presupuestos,ventas';
 function previewData(data,request){
  requireState(exact(data,'counts,id,reverseSales,reviewHash,stock,target'),'PREVIEW');
  const echoed=input({target:data.target,reverseSales:data.reverseSales});
  requireState(Object.keys(request.target).every(k=>echoed.target[k]===request.target[k])&&
   JSON.stringify(echoed.reverseSales)===JSON.stringify(request.reverseSales),'MISMATCH');
  requireState(exact(data.counts,countKeys)&&Object.values(data.counts).every(n=>Number.isSafeInteger(n)&&n>=0)&&
   Array.isArray(data.stock)&&(!data.stock.length||request.reverseSales.length>0),'PREVIEW');
  const stock=data.stock.map(row=>{
   requireState(exact(row,'general,next,previous,productKey')&&key(row.productKey)&&hash(row.previous)&&hash(row.next)&&Number.isFinite(row.general),'PREVIEW');
   return Object.freeze({...row});
  });
  return Object.freeze({...request,...ticket(data),counts:Object.freeze({...data.counts}),stock:Object.freeze(stock)});
 }
 function outcome(value,t,permanent=false){
  requireState(matches(ticket(value),t),'MISMATCH');
  if(permanent&&value.status==='committed'){
   requireState(exact(value,'cutId,id,receiptHash,reviewHash,status')&&hash(value.receiptHash)&&uuid(value.cutId),'RECEIPT');
  }else if(!permanent&&['committed','restored'].includes(value.status)){
   requireState(exact(value,'backupHash,cutId,id,receiptHash,reviewHash,status')&&
    hash(value.receiptHash)&&hash(value.backupHash)&&uuid(value.cutId),'RECEIPT');
  }else requireState(exact(value,'id,reviewHash,status')&&['prepared','cancelled','unknown','stale'].includes(value.status),'STATUS');
  return Object.freeze({...value});
 }
 function create({permanent=false,send,storage,current,databaseId,uid,authorizePending}){
  requireState(typeof send==='function'&&typeof current==='function'&&key(uid)&&key(databaseId)&&
   ['getItem','setItem','removeItem'].every(k=>typeof storage?.[k]==='function'),'HOST');
  const slot='sv.admin.delete.v4:'+JSON.stringify([databaseId,uid]);
  let active=true,intent=null,review=null,job=null;
  function guard(){
   if(!active||current()!==true){active=false;throw Object.assign(Error('La sesión cambió.'),{code:'SV_DELETE_SESSION'});}
  }
  function pending(){
   guard();
   const text=storage.getItem(slot);
   if(text===null)return null;
   const data=JSON.parse(text);
   requireState(exact(data,'id,reviewHash'),'JOURNAL');
   const ref=ticket(data);
   if(authorizePending!==undefined){
    let valid=false;
    try{valid=authorizePending(ref)===true;}catch{}
    if(!valid)active=false;
    guard();
   }
   return ref;
  }
  function request(target,{reverseSales=[]}={}){
   guard();requireState(!job&&!intent&&!pending(),'BUSY');
   intent=input({target,reverseSales});
   return intent;
  }
  function run(action,ref,fn){
   guard();
   if(job){
    requireState(job.action===action&&job.ref===ref,'BUSY');
    return job.task;
   }
   const task=Promise.resolve().then(()=>{guard();return fn();}).finally(()=>{job=null;});
   job={action,ref,task};return task;
  }
  function preview(ref){
   return run('preview',ref,async()=>{
    requireState(intent&&intent===ref&&!pending(),'REQUEST');
    if(review)return job.cancel?dispatch('cancel',ticket(review)):review;
    const value=await send('preview',intent);
    guard();requireState(!pending(),'BUSY');
    review=previewData(value,intent);
    if(job.cancel)return dispatch('cancel',ticket(review));
    return review;
   });
  }
  async function dispatch(action,t,cancelPending=false){
   guard();
   const held=pending();
   if(held)requireState(matches(held,t),'BUSY');
   const token=JSON.stringify(t);
   if(action==='confirm'||action==='cancel'){
    requireState(cancelPending?held&&action==='cancel':!held,'BUSY');
    if(!cancelPending)storage.setItem(slot,token);
    requireState(storage.getItem(slot)===token,'JOURNAL');
    guard();
    intent=review=null;
   }
   let result;
   try{
    const value=await send(action,t);
    guard();
    result=outcome(value,t,permanent);
    if(action==='confirm')requireState(result.status!=='prepared','RECEIPT');
   }catch(error){
    guard();
    if(action==='resolve')throw error;
    // El envío pudo confirmarse sin devolver el acuse. Sólo consultar.
    return Object.freeze({...t,status:'unknown'});
   }
   if(!['unknown','prepared'].includes(result.status)&&storage.getItem(slot)===token)storage.removeItem(slot);
   return result;
  }
  function confirm(ref){
   return run('confirm',ref,()=>{
    requireState(review&&ref===review,'REVIEW');
    return dispatch('confirm',ticket(review));
   });
  }
  function cancel(ref){
   guard();
   if(job?.action==='preview'&&ref===intent){
    job.cancel=true;
    return job.task;
   }
   return run('cancel',ref,async()=>{
    if(!review&&intent&&ref===intent){
     intent=null;return Object.freeze({status:'cancelled'});
    }
    if(review&&review===ref)return dispatch('cancel',ticket(review));
    const t=pending();
    requireState(t&&matches(t,ticket(ref)),'REVIEW');
    const status=await dispatch('resolve',t);
    if(status.status!=='prepared')return status;
    return dispatch('cancel',t,true);
   });
  }
  function resolve(ref,{pendingOnly=false}={}){
   return run('resolve',ref,()=>{
    const t=ref?ticket(ref):pending();requireState(t,'TICKET');
    if(pendingOnly)requireState(matches(t,pending()||{}),'JOURNAL');
    return dispatch('resolve',t);
   });
  }
  function backup(ref){
   return run('backup',ref,async()=>{
    const t=ticket(ref),data=await send('backup',t);
    guard();
    const result=outcome(data,t);
    requireState(['committed','restored'].includes(result.status)&&
     ['receiptHash','backupHash','cutId'].every(k=>!Object.hasOwn(ref,k)||ref[k]===result[k]),'BACKUP');
    return result;
   });
  }
  return Object.freeze({request,preview,confirm,cancel,resolve,...(permanent?{}:{backup}),pending,dispose(){
   active=false;intent=review=null;
  }});
 }
 return Object.freeze({create,input,ticket});
});
