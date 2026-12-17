'use strict';
// Puerto local por inyección explícita. Nunca busca una base ni instala acciones en window.
const {isDeepStrictEqual:same}=require('node:util');
const Controller=require('../js/core/v4/admin-delete-controller');
const Provider=require('./local-admin-delete-sqlite-v4');
const {check,rights}=require('./local-admin-delete-plan-v4');

function openLocalHost(options){return open(options,false);}
function openIntegralHost(options){return open(options,true);}
async function open({mode,directory,seed,authority,session,settlementEvidence},integral){
 check(mode==='v4-fictional'&&typeof authority==='function'&&typeof session==='function','local-only');
 check(integral?typeof settlementEvidence==='function':settlementEvidence===undefined,'settlement-provider');
 const bound=session();
 function access(){
  const value=authority(),profile=rights(value);
  if(!integral)return profile;
  check(bound?.uid===profile.uid&&bound.authUid===profile.uid&&bound.active===true&&
   bound.impersonating===false&&!bound.viewing&&!bound.passwordChangeRequired&&
   value.active===true&&value.permissionRevision===bound.permissionRevision,'session');
  check(profile.canDeleteSale&&profile.canDeleteOT&&value.canReverseStock===true&&
   value.canReversePayment===true&&value.canReversePurchase===true,'settlement-authority');
  return {...profile,canReverseStock:value.canReverseStock===true,
   canReversePayment:value.canReversePayment===true,canReversePurchase:value.canReversePurchase===true};
 }
 const principal=access();
 check(bound&&typeof bound==='object','session');
 let active=true;
 function current(){
  try{active=active&&session()===bound&&same(principal,access());}
  catch{active=false;}
  return active;
 }
 function valid(){check(current(),'session');return principal;}
 const db=await Provider.open({directory,seed,authority:valid,settlementEvidence});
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
 if(integral){
  // Sólo selección por venta y ticket. Nunca se reciben permisos, parches ni eventos del operador.
  function sale(key){
   valid();
   return Controller.input({target:{scope:'venta',saleKey:key},reverseSales:[]}).target.saleKey;
  }
  function ticket(input){
   valid();
   const ref=Controller.ticket(input);
   check(same(input,ref),'input');
   db.settlementTicket(ref);
   return ref;
  }
  async function preview(key){
   const review=await db.prepareF8(sale(key));
   valid();return review;
  }
  async function confirm(input){
   const ref=ticket(input),result=await db.confirm(ref);
   valid();return summary(ref,result);
  }
  function resolve(input){
   const ref=ticket(input);
   return summary(ref,db.status(ref));
  }
  return Object.freeze({databaseId,preview,confirm,resolve,
   recover:key=>db.recoverF8(sale(key)),
   cancel(input){const ref=ticket(input);return summary(ref,db.cancel(ref));},
   backup(input){const ref=ticket(input);return {...resolve(ref),evidence:db.archiveF8(ref)};},
   close(){active=false;db.close();}});
 }
 const transport=Object.freeze({databaseId,uid,send,current});
 return Object.freeze({transport,connect(storage){
  valid();return Controller.create({...transport,storage});
 },close(){active=false;db.close();}});
}
module.exports=Object.freeze({openLocalHost,openIntegralHost});
