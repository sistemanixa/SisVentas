'use strict';
// Puerto local por inyección explícita. Nunca busca una base ni instala acciones en window.
const {isDeepStrictEqual:same}=require('node:util');
const Controller=require('../js/core/v4/admin-delete-controller');
const Provider=require('./local-admin-delete-sqlite-v4');
const {check,rights}=require('./local-admin-delete-plan-v4');

async function openLocalHost({mode,directory,seed,authority,session}){
 check(mode==='v4-fictional'&&typeof authority==='function'&&typeof session==='function','local-only');
 const bound=session(),principal=rights(authority());
 check(bound&&typeof bound==='object','session');
 let active=true;
 function current(){
  try{active=active&&session()===bound&&same(principal,rights(authority()));}
  catch{active=false;}
  return active;
 }
 function valid(){check(current(),'session');return principal;}
 const db=await Provider.open({directory,seed,authority:valid});
 const {databaseId}=db,uid=principal.uid;
 function summary(request,result){
  check(result.id===request.id,'identity');
  const status={...request,status:result.status};
  if(!result.receipt)return status;
  const receipt=result.receipt;
  check(receipt.reviewHash===request.reviewHash&&receipt.actor===uid,'receipt');
  // status/resolve ya cotejó el respaldo independiente con el corte y el acuse.
  return {...status,receiptHash:receipt.hash,backupHash:receipt.backupHash,cutId:receipt.cutId};
 }
 async function send(action,payload){
  valid();
  if(action==='preview'){
   const {target,reverseSales}=Controller.input(payload);
   const result=await db.prepare(target,{reverseSales});
   valid();return result;
  }
  const request=Controller.ticket(payload);
  check(same(payload,request),'input');
  let result;
  switch(action){
   case 'confirm':result=await db.confirm(request);break;
   case 'cancel':result=db.cancel(request);break;
   case 'resolve':result=db.status(request);break;
   case 'backup':
    result=db.status(request);
    check(result.receipt,'backup-pending');break;
   default:check(false,'action');
  }
  valid();return summary(request,result);
 }
 const transport=Object.freeze({databaseId,uid,send,current});
 return Object.freeze({transport,connect(storage){
  valid();return Controller.create({...transport,storage});
 },close(){active=false;db.close();}});
}
module.exports=Object.freeze({openLocalHost});
