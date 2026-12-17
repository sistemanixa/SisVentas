'use strict';
// Internal factory only. Supply trusted per-request identity, policy and conditional store.
const Graph=require('./sale-delete-target-index');
const Relations=require('./sale-delete-target-projections');
const F=require('./sale-financial-dependencies-model');
const List=require('./record-list-model');
const Operational=require('./operational-read-model');
const Policy=require('./ot-lifecycle-policy');
const {isDeepStrictEqual:same}=require('node:util');
const valid=s=>typeof s==='string'&&/^[-\w]{1,128}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
const kinds=new Map([['delivery','delivery'],['returnReceived','return'],['custody','custody']]);
const reject=()=>{throw Error('Revisá el estado de la OT');};
// Match the explicit states accepted by stock-clean-ot-patch.proofFor.
// Never infer an active OT from missing history or from a negative closed check.
function deliveryOpen(ot,access){
 return access?.closed===false&&['pendiente','en_curso','en_proceso','asignada'].includes(ot?.estado)&&
  !ot.eliminado&&!ot.anulada&&!ot.cancelada&&!ot.finalizada&&!ot.completada&&!ot.cerrada;
}
function applyLeaves(original,prefix,patch){
 const row=structuredClone(original);
 for(const [path,value] of Object.entries(patch)){
  if(!path.startsWith(prefix+'/'))continue;
  const keys=path.slice(prefix.length+1).split('/');
  if(!keys.every(valid))reject();
  let target=row;
  for(const k of keys.slice(0,-1))target=target[k]??={};
  if(value===null)delete target[keys.at(-1)];
  else target[keys.at(-1)]=structuredClone(value);
 }
 return row;
}
function create({Adapter,authenticatedActor,authorize,readFresh,isService,atomicCommit,now=Date.now}){
 if([Adapter?.create,authenticatedActor,authorize,readFresh,isService,atomicCommit].some(f=>typeof f!=='function'))
  throw TypeError('Faltan dependencias de OT');
 return async function confirm(input){
  let submitted=false,conflict=false;
  try{
   const {otKey,kind,operationId,expectedRevision,at,lines,hash,cutId}=structuredClone(input);
   const clock=now();
   if(!valid(otKey)||!valid(operationId)||!valid(cutId)||!kinds.has(kind)||!Number.isSafeInteger(at)||
      !Number.isSafeInteger(clock)||Math.abs(at-clock)>60000||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))reject();
   const actor=await authenticatedActor();
   if(!valid(actor?.uid)||!valid(actor.role)||actor.viewing||actor.realUid&&actor.uid!==actor.realUid)reject();
   const preconditions={};
   async function raw(path){
    if(!Object.hasOwn(preconditions,path)){
     const v=await readFresh(path);
     if(v===undefined)reject();
     preconditions[path]=structuredClone(v);
    }
    return structuredClone(preconditions[path]);
   }
   const profile=await raw('sv_chat_roles/'+actor.uid),permissions=await raw('sv_permisos/'+actor.role);
   const reset=await raw('sv_access_resets/'+actor.uid);
   if(profile?.rol!==actor.role||reset?.required||!same(reset?.version??null,actor.accessVersion??null)||
      permissions?.indiceRevision!==actor.permissionRevision)reject();
   const path='sisventas/ordenes_trabajo/'+otKey,mirror='sisventas/listados_resumen/ordenes_trabajo/'+otKey;
   const original=await raw(path);
   const access=await authorize({actor,kind:kinds.get(kind),otKey,original:structuredClone(original),readFresh:raw});
   if(access?.allowed!==true||typeof access.closed!=='boolean')reject();
   if(kind==='delivery'&&!deliveryOpen(original,access))reject();
   if(lines?.some(l=>l&&Object.hasOwn(l,'undoDelivery'))&&(access.closed||actor.role!=='admin'||kind!=='delivery'))reject();
   Policy.authority(profile,permissions,kinds.get(kind),access.closed);
   const marker=await raw('sisventas/config/stockFlow');
   if(marker?.cutId!==cutId||original?.stockTransition?.operationId===operationId)reject();
   const adapter=Adapter.create({readFresh:raw,capture:()=>actor,current:a=>a===actor,
    operationId:()=>operationId,now:()=>at,isService,conditionalUpdate:async patch=>{
     if(F.digest(patch)!==hash||submitted)reject();
     const oldMirror=await raw(mirror);
     const equal=(x,y)=>same(F.normalizeRtdb(x),F.normalizeRtdb(y));
     if(!equal(oldMirror,List.summary('ordenes_trabajo',original)))reject();
     const next=applyLeaves(original,path,patch);
     if(!equal(applyLeaves(oldMirror,mirror,patch),List.summary('ordenes_trabajo',next)))reject();
     for(const p of Object.keys(preconditions).filter(p=>p.startsWith('sisventas/inventario_operativo/'))){
      const summary=p.replace('sisventas/','sisventas/compras_resumen/');
      const previous=await raw(summary);
      const empty=kind==='delivery'&&preconditions[p]===null&&previous===null;
      if((!empty&&!equal(previous,Operational.summary('inventario_operativo',preconditions[p])))||
         !equal(applyLeaves(empty?{}:previous,summary,patch),Operational.summary('inventario_operativo',applyLeaves(empty?{}:preconditions[p],p,patch))))reject();
     }
     const graph=await Relations.augment({patch,raw});
     if(!graph.maintained||!patch[Graph.recordPath(path)]||!patch[Graph.ROOT+'/coverage'])reject();
     Graph.validateRecord(path,next,patch[Graph.recordPath(path)]);
     submitted=true;
     let ack;
     try{ack=await atomicCommit({operationId,patch,preconditions,actor:{uid:actor.uid}});}
     catch(e){conflict=e?.code==='SV_OT_JOINT_CONFLICT';throw e;}
     if(ack?.committed!==true||ack.operationId!==operationId)reject();
    }});
   const handle=await adapter.prepare({otKey,kind,expectedRevision});
   const result=await adapter.save(handle,lines);
   if(!submitted||result.status!=='committed')reject();
   return {committed:true,operationId};
  }catch(cause){
   throw Object.assign(Error('No se confirmó la operación de OT'),{code:!submitted||conflict?'VALIDATION_FAILED':'SV_OT_JOINT_UNKNOWN',cause});
  }
 };
}
module.exports={create,deliveryOpen};
