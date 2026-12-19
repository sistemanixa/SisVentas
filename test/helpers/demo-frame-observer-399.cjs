'use strict';
// Observador de ensayo. No emite credenciales ni sustituye la autoridad o la exclusión RTDB.
const {digest}=require('../../cotizador/labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const existsPaths=new Set([require('../../cotizador/client-history-model').ROOT,require('../../cotizador/sale-financial-dependencies-model').ROOT]);
const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{code:'SV_DEMO_FRAME_MISMATCH',reason})};
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
function observe(input,{clients=false}={}){
 const {frameHash,...f}=structuredClone(input),{lease,patch,preconditions:old}=f;
 const key=['receipt','annul'].includes(f.purpose)?'orderKey':['delivery','undoDelivery'].includes(f.purpose)?'otKey':clients&&['clientAddress','clientDelete'].includes(f.purpose)?'clientKey':null;
 check(key&&f.schema===1&&typeof f[key]==='string'&&f[key]&&f.operationId&&f.cutId,'schema');
 check(frameHash===digest(f),'hash');
 check(lease.actorUid===f.actorUid&&lease.mode==='user'&&lease.fence&&lease.digest&&lease.opId,'lease');
 const receipt='sv_labor_receipts/'+lease.opId;
 check(same(lease,old.sv_labor_guard)&&old[receipt]===null&&patch.sv_labor_guard===null,'exclusion');
 check(patch[receipt]?.actorUid===lease.actorUid&&patch[receipt].digest===lease.digest&&patch[receipt].fence===lease.fence,'receipt');
 const paths=Object.keys(patch),set=new Set(paths);
 for(const p of paths){
  const parts=p.split('/');
  check(parts.every(k=>k&&!['__proto__','prototype','constructor'].includes(k)),'path');
  while(parts.length>1){parts.pop();check(!set.has(parts.join('/')),'overlap')}
 }
 let used=false;
 return function inspect({image,actor,body,verifiedHash}){
  check(!used,'duplicate');
  check(verifiedHash===frameHash,'proof');
  check(same(body,patch)&&digest({...f,patch:body})===frameHash,'body');
  check(actor.uid===f.actorUid&&actor.role===f.role&&actor.permissionRevision===f.permissionRevision&&actor.accessVersion===f.accessVersion,'identity');
  const profile=image.sv_chat_roles?.[actor.uid],cfg=image.sv_permisos?.[actor.role],reset=image.sv_access_resets?.[actor.uid];
  check(profile?.activo===true&&profile.rol===actor.role&&cfg?.indiceRevision===actor.permissionRevision&&reset?.required!==true&&(reset?.version??null)===(actor.accessVersion??null),'session');
  check(image.sisventas.config.stockFlow?.cutId===f.cutId,'cut');
  let existsOnly=0;
  for(const [p,expected]of Object.entries(old)){
   const value=p.split('/').reduce((node,k)=>node!=null&&own(node,k)?node[k]:null,image)??null;
   const presence=existsPaths.has(p)&&(expected===null||expected===true);
   if(presence)existsOnly++;
   check(same(presence?(value===null?null:true):value,expected),'old');
  }
  check(Number.isSafeInteger(lease.expiresAt)&&lease.expiresAt>Date.now(),'expired');
  used=true;
  return {destinations:paths.length,conditions:Object.keys(old).length,existsOnly}
 }
}
module.exports={observe};
