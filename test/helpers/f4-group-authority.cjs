'use strict';
// Ensayo sin rutas. El emisor recibe únicamente su par. La autoridad conserva
// el árbol único y sus claves públicas, nunca una segunda base con datos copiados.
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('../../cotizador/labor-guard');
const {createLab}=require('./shared-rtdb-lab.cjs');
const {open}=require('./client-shared-tree.cjs');
const group=require('./f4-group-contract.cjs');
const check=ok=>{if(!ok)throw Object.assign(Error('Revisión de baja no acreditada.'),{code:'F4_REVIEW'});};
function createAuthority({kind,request,current,session,publicKeys,preparationKeys,durable,authorize}){
 check(kind==='v4-fictional');
 const bound=structuredClone(session());
 // createLab invoca esta autoridad también al sellar el PUT condicional.
 function claims(){
  const actor=current();
  check(same(bound,session())&&bound.sessionId&&bound.uid===bound.authUid&&actor.uid===bound.uid&&
   actor.svAccessVersion===bound.accessVersion&&!bound.viewing&&!bound.impersonating&&!bound.passwordChangeRequired);
  return actor;
 }
 const lab=createLab({request,current:claims,publicKeys,preparationKeys,durable});
 if(durable?.mode==='recover'){
  check(typeof authorize==='function'&&!lab.commit&&!lab.seed&&!lab.read);
  const revision=durable.revision,databaseId=new URL(lab.databaseURL).searchParams.get('ns');
  return Object.freeze({resolve:async input=>{
   try{
    const review=structuredClone(input),{hash,...body}=review;
    check(hash===digest(body)&&review.databaseId===databaseId&&review.purpose==='clientDelete'&&review.clientKey===group.key);
    check(Number.isSafeInteger(review.revision)&&review.revision>0&&review.revision<revision);
    // El archivo nunca autoriza por sí mismo. Exigir al anfitrión una decisión
    // vigente vinculada a la cuenta, a su revisión y al corte de lectura.
    const fresh=async()=>{
     const actor=claims();
     const live=await authorize({databaseId,revision,uid:actor.uid});
     check(live?.allowed===true&&live.databaseId===databaseId&&live.revision===revision);
     check(same(live.actor,review.actor)&&live.actor.uid===actor.uid&&live.actor.role==='admin'&&live.actor.accessVersion===actor.svAccessVersion);
     claims();
    };
    await fresh();
    const [proof]=await lab.recoverMany(revision,[review.id]);
    const backup=proof.backup;
    check(review.actor.context===digest([bound,claims(),backup.sv_permisos.admin,backup.sv_chat_roles[bound.uid],backup.sv_access_resets[bound.uid]]));
    const result=committed(review,proof);
    await fresh();
    return result;
   }catch{check(false);}
  }});
 }
 return Object.freeze({lab,current:claims,session});
}
function committed(review,{receipt,backup}){
 check(receipt.actorUid===review.actor.uid&&receipt.digest===review.hash);
 check(same(receipt.result,{operationId:review.id,counts:review.counts}));
 check(receipt.fence&&receipt.confirmedAt>0&&digest(backup)===review.source);
 return {status:'committed',id:review.id,reviewHash:review.hash,cutId:review.revision+1,
  backupHash:review.source,receiptHash:digest(receipt)};
}
function connect({lab,current:claims,session},pair){
  const kind='v4-fictional';
  const api=channel=>open({kind,lab:channel,current:claims,session,pairs:{clientDelete:pair}});
  const writer=api(lab);
  async function preview(){
   const review=await writer.prepareManifestGroup();
   claims();
   return review;
  }
  async function decide(action,input){
   const review=structuredClone(input),{hash,...body}=review;
   check(review.clientKey===group.key&&review.purpose==='clientDelete'&&hash===digest(body));
   check(['confirm','resolve','backup'].includes(action));
   claims();
   if(action==='confirm')await writer.confirm(review);
   // Vincular la lectura del comprobante y su respaldo al mismo corte
   // autorizado. La revisión de confirmación permanece estable tras otras bajas.
   const head=await lab.read();
   if(action==='resolve'&&head.revision===review.revision){
    const pending=await writer.recover(review);
    check(pending.status==='prepared');
    claims();
    return {status:'prepared',id:review.id,reviewHash:hash};
   }
   check(head.revision>review.revision);
   let proof;
   const verifier=api({databaseURL:lab.databaseURL,read:async()=>head,recover:async id=>{
    check(id===review.id);
    [proof]=await lab.recoverMany(head.revision,[id]);
    return proof;
   }});
   const status=await verifier.recover(review);
   claims();
   check(status.status==='committed');
   return committed(review,proof);
  }
  const protect=fn=>async input=>{
   try{return await fn(input);}catch{check(false);}
  };
  return Object.freeze({preview:protect(preview),confirm:protect(r=>decide('confirm',r)),
   resolve:protect(r=>decide('resolve',r)),backup:protect(r=>decide('backup',r))});
}
module.exports={createAuthority,connect};
