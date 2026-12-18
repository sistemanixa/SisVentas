'use strict';
// Lab-only boundary. This proof never becomes a Firebase custom claim.
const {verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {parts,digest}=require('./labor-guard');
const {pool}=require('./payment-snapshot');
function check(ok){if(!ok)throw Object.assign(Error('Lote demo sin autorización vigente.'),{statusCode:409,code:'SV_DEMO_FRAME'});}
function gate(databaseURL,fetchImpl,options){
 check(/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/\?ns=demo-[a-z0-9-]+$/.test(databaseURL)&&
  !['8080','8766','4173','53490','24189','24204'].includes(new URL(databaseURL).port)&&
  typeof fetchImpl==='function'&&fetchImpl!==globalThis.fetch);
 const {proof,current,publicKey,backupPort,purpose:bound}=options||{};
 check(typeof proof==='function'&&typeof current==='function'&&publicKey?.type==='public'&&publicKey.asymmetricKeyType==='ed25519');
 const used=new Set();
 async function send({patch,lease,actor,override,read,backup,frame:provided,session,url,init}){
  const packet=structuredClone(proof(provided&&structuredClone(provided))),{frame,signature}=packet;
  const {frameHash,...body}=frame,{purpose,operationId,actorUid,preconditions:old}=body;
  const ot=['delivery','undoDelivery'].includes(purpose),key=ot?'otKey':'orderKey';
  check(bound===purpose&&(ot||['receipt','annul'].includes(purpose)));
  check(same(Object.keys(body).sort(),['schema','purpose','actorUid','role','permissionRevision','accessVersion',
   'operationId','cutId','lease','preconditions','patch',key].sort())&&body.schema===1&&
   [body[key],operationId,body.cutId,actorUid,body.role].every(x=>typeof x==='string'&&parts(x).length===1));
  check(frameHash===digest(body)&&typeof signature==='string'&&verify(null,
   Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frameHash])),publicKey,Buffer.from(signature,'base64')));
  const t=override.token,receipt='sv_labor_receipts/'+lease.opId,r=patch[receipt];
  check(same(frame.lease,lease)&&same(old.sv_labor_guard,lease)&&old[receipt]===null&&patch.sv_labor_guard===null&&
   r?.actorUid===actorUid&&r.fence===lease.fence&&r.digest===lease.digest&&r.result.operationId===operationId&&
   lease.mode==='user'&&lease.actorUid===actorUid&&override.uid===actorUid&&t.actorUid===actorUid&&
   t.svLaborService===true&&t.mode==='commit'&&t.fence===lease.fence&&t.digest===lease.digest&&t.opId===lease.opId);
  const profile=old['sv_chat_roles/'+actorUid],role=old['sv_permisos/'+body.role],reset='sv_access_resets/'+actorUid;
  check(profile?.activo===true&&profile.rol===body.role&&Number.isSafeInteger(body.permissionRevision)&&body.permissionRevision>=0&&
   role?.indiceRevision===body.permissionRevision&&Object.hasOwn(old,reset)&&!old[reset]?.required&&
   (old[reset]?.version??null)===body.accessVersion&&(t.svAccessVersion??null)===body.accessVersion);
  if(ot){
   check(backupPort&&typeof backupPort.commit==='function'&&typeof backupPort.read==='function'&&
    same(provided,frame)&&typeof session==='function'&&actor.operation==='ot-lifecycle'&&
    actor.otLifecycle?.kind==='delivery'&&actor.otLifecycle.otKey===body.otKey&&lease.opId===operationId&&
    backup?.uid===actorUid&&backup.operationId===operationId&&backup.cutId===body.cutId&&
    backup.requestHash===lease.digest&&digest(backup)===r.result.backupHash);
   if(purpose==='undoDelivery')check(body.role==='admin');
  }else{
   check(!provided&&!backup&&actor.operation==='oc-receipt-standalone-v4'&&
    lease.opId==='oc4_'+digest([actorUid,body.orderKey,operationId])&&role.indiceModulos?.ordenes===true&&
    role.acciones?.ordenes?.[purpose==='receipt'?'registrarRecepcion':'anularRecepcion']===true);
  }
  const paths=Object.keys(old),targets=Object.keys(patch);
  check(paths.length<=320&&targets.length<=256&&targets.every(p=>paths.some(q=>p===q||p.startsWith(q+'/'))));
  for(const p of paths)parts(p);
  await pool(paths,async p=>check(same(await read(p),old[p])),16);
  const claims=current();
  if(ot)check(session()!==false&&same(provided,frame)&&digest(backup)===r.result.backupHash);
  check(claims?.uid===actorUid&&!claims.svPasswordChangeRequired&&(claims.svAccessVersion??null)===body.accessVersion&&
   actor.uid===actorUid&&actor.role===body.role&&actor.permissionRevision===body.permissionRevision&&
   same(patch,frame.patch)&&same(JSON.parse(init.body),frame.patch)&&same(lease,frame.lease)&&
   !used.has(lease.fence)&&Number.isSafeInteger(lease.expiresAt)&&Date.now()<lease.expiresAt);
  used.add(lease.fence);
  const request={...init,redirect:'error',headers:{...init.headers,'x-sv-demo-frame-hash':frameHash},demoFrame:{frame,signature}};
  if(!ot)return fetchImpl(url,request);
  const response=await backupPort.commit(url,request,structuredClone(backup));
  if(response?.ok)check(digest(await backupPort.read(operationId))===r.result.backupHash);
  return response;
 }
 return {send,backupPort};
}
module.exports={gate};
