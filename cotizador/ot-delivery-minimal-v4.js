'use strict';
// Experiment only. No route. Keep confirm private to the authenticated host.
// Only projection may cross to the stock planner, never to a detail editor.
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Joint=require('./ot-joint-commit-v4');
const Policy=require('./ot-lifecycle-policy');
const valid=k=>typeof k==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(k)&&!['__proto__','prototype','constructor'].includes(k);
const deny=()=>{throw Object.assign(Error('Volvé a preparar la entrega de la OT.'),{code:'VALIDATION_FAILED'});};
const header='id tecnico cliente ventaFbKey stockFlowRevision _svListRevision _svListOperation'.split(' ');
const material=('productoKey vendida entregada instalada cantidadInstalada devueltaPendiente devuelta enTecnico danada faltante '+
 'esManoDeObra stockPendiente _recuperado cod codigo descripcion desc unidad adicionalOT destinoVenta ventaDestinoFbKey tipo clase categoria').split(' ');
function select(row,fields){
 if(!row||typeof row!=='object'||Array.isArray(row))deny();
 const out={};
 for(const k of fields)if(Object.hasOwn(row,k)){
  const v=row[k];
  if(v!==null&&!['string','boolean','number'].includes(typeof v))deny();
  out[k]=v;
 }
 return out;
}
function project(ot){
 const out=select(ot,header);
 if(!ot.materiales||typeof ot.materiales!=='object')deny();
 out.materiales=Object.fromEntries(Object.entries(ot.materiales).map(([k,v])=>{
  if(!valid(k))deny();
  return [k,select(v,material)];
 }));
 // Only collision/sequence checks and the previous proof are needed.
 out.audit=Object.values(ot.audit??{}).filter(v=>v?.tipo==='entrega_deshecha')
  .map(v=>({...select(v,['tipo','operationId']),remito:select(v.remito??{},['id'])}));
 out.remitosEntrega=Object.fromEntries(Object.entries(ot.remitosEntrega??{}).map(([k,v])=>{
  if(!valid(k))deny();
  return [k,{...select(v,['id']),stockProof:!!v.stockProof}];
 }));
 if(ot.stockTransition?.kind==='delivery'){
  const prior=ot.stockTransition;
  if(prior.operationId===ot._svListOperation&&prior.afterOTRevision===ot.stockFlowRevision&&
     ot.remitosEntrega?.[prior.operationId]?.id===prior.operationId&&!ot.remitosEntrega[prior.operationId].stockProof){
   // A prior proof is copied into its receipt. Never truncate it for a new plan.
   deny();
  }
 }
 return out;
}
function create({enabled=false,databaseId,authenticatedActor,readAsUser,readFresh,authorize,
 Adapter,isService,atomicCommit,now=Date.now}={}){
 if(enabled!==true)return null;
 if(!valid(databaseId)||[authenticatedActor,readAsUser,readFresh,authorize,Adapter?.create,isService,atomicCommit,now]
  .some(f=>typeof f!=='function'))deny();
 async function identity(){
  const actor=structuredClone(await authenticatedActor());
  if(!valid(actor?.uid)||!valid(actor.role)||actor.viewing||actor.realUid&&actor.realUid!==actor.uid||
    actor.databaseId!==databaseId||!Number.isSafeInteger(actor.permissionRevision)||actor.permissionRevision<0||
    !Number.isSafeInteger(actor.epoch)||actor.epoch<0)deny();
  return actor;
 }
 async function prepare({otKey,expectedRevision,expectedListRevision,cutId}){
  if(!Number.isSafeInteger(expectedListRevision)||expectedListRevision<0||!valid(otKey)||!valid(cutId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)deny();
  const actor=await identity(),path='sisventas/ordenes_trabajo/'+otKey,marker='sisventas/config/stockFlow';
  const old=Object.create(null);
  async function raw(p){
   if(!Object.hasOwn(old,p)){
    const v=p===path?await readAsUser(path,actor):await readFresh(p);
    if(v===undefined)deny();
    old[p]=structuredClone(v);
   }
   return structuredClone(old[p]);
  }
  const profile=await raw('sv_chat_roles/'+actor.uid),cfg=await raw('sv_permisos/'+actor.role);
  const reset=await raw('sv_access_resets/'+actor.uid),cut=await raw(marker);
  if(profile?.rol!==actor.role||cfg?.indiceRevision!==actor.permissionRevision||reset?.required||
    !same(reset?.version??null,actor.accessVersion??null)||cut?.schema!==1||cut.ready!==true||cut.cutId!==cutId)deny();
  Policy.authority(profile,cfg,'delivery');
  const ot=await raw(path);
  if(!ot||ot._svListSummary||ot.eliminado===true||ot.stockFlowRevision!==expectedRevision||
    ot._svListRevision!==expectedListRevision)deny();
  const access=await authorize({actor,kind:'delivery',otKey,original:structuredClone(ot),readFresh:raw});
  if(access?.allowed!==true||typeof access.closed!=='boolean'||!same(actor,await identity()))deny();
  const projection=project(ot);
  // No client-supplied proof. Seal every dependency including omitted fields.
  const seals=Object.entries(old).map(([p,v])=>[p,digest(v)]);
  for(const p of Object.keys(old))delete old[p];
  let used=false;
  async function confirm(input){
   if(used)deny();
   used=true;
   const body=structuredClone(input);
   if(body?.kind!=='delivery'||body.otKey!==otKey||body.expectedRevision!==expectedRevision||
      body.cutId!==cutId||!Array.isArray(body.lines)||body.lines.some(l=>!l||Object.hasOwn(l,'undoDelivery')))deny();
   const execute=Joint.create({Adapter,isService,now,authorize,authenticatedActor:async()=>{
    const current=await identity();
    if(!same(current,actor))deny();
    return current;
   },readFresh:p=>p===path?readAsUser(p,actor):readFresh(p),atomicCommit:async plan=>{
    if(!same(actor,await identity())||seals.some(([p,h])=>!Object.hasOwn(plan.preconditions,p)||
       digest(plan.preconditions[p])!==h))throw Object.assign(Error('Cambió la OT.'),{code:'SV_OT_JOINT_CONFLICT'});
    return atomicCommit(plan);
   }});
   return execute(body);
  }
  return Object.freeze({projection,confirm});
 }
 return Object.freeze({prepare});
}
module.exports=Object.freeze({create});
