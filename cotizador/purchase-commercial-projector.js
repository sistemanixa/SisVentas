'use strict';
const crypto=require('node:crypto'),Plan=require('./purchase-commercial-projections'),ExteriorPlan=require('./purchase-exterior-close-projections'),F=require('./sale-financial-dependencies-model');
const plans=new WeakMap(),commits=new WeakMap(),OPERATION='purchase-commercial-project';
const SourceShape=require('./purchase-exterior-source-shape');
const fail=()=>Object.assign(Error('La actualización de índices de compra no está autorizada.'),{code:'SV_PURCHASE_COMMERCIAL_CAPABILITY',statusCode:403});
const opId=id=>'purchase_commercial_projection_'+crypto.createHash('sha256').update(id).digest('hex');
function allowedPath(path,value,id){return Plan.financialPath(path)||SourceShape.isProjectionEntry(path,value)||['sv_sale_delete_relations/v1/','sv_commercial_pages/v1/','sv_client_accounts/v1/'].some(prefix=>path.startsWith(prefix))||['sv_sale_delete_relations/config/ready','sv_commercial_pages_config/ready','sv_client_accounts_config/ready'].includes(path)&&value===true||path==='sv_purchase_pending/'+id&&value===null||path==='sv_purchase_approval_sources/'+id&&value===null||path==='sv_purchase_commercial_active'&&value===null;}
function consume(plan,scope){
 const proof=plans.get(plan);if(!proof||proof.scope!==scope)throw fail();plans.delete(plan);
 const commitProof={};commits.set(commitProof,{operationId:proof.operationId,patch:structuredClone(proof.patch),fence:scope.lease.fence,opId:scope.lease.opId,digest:scope.lease.digest});
 return{operationId:proof.operationId,patch:structuredClone(proof.patch),commitProof};
}
function commitClaims(proof,actor,lease,patch){
 const value=commits.get(proof);if(!value||actor?.uid!=='sv-labor-service'||actor.mode!=='server'||actor.operation!==OPERATION||lease.actorUid!=='sv-labor-service'||value.fence!==lease.fence||value.opId!==lease.opId||value.digest!==lease.digest||lease.opId!==opId(value.operationId))throw fail();
 const meaningful=Object.fromEntries(Object.entries(patch).filter(([path])=>path!=='sv_labor_guard'&&path!=='sv_labor_receipts/'+lease.opId));
 if(Object.entries(meaningful).some(([path,entry])=>!allowedPath(path,entry,value.operationId)))throw fail();
 if(F.digest(meaningful)!==F.digest(value.patch))throw fail();commits.delete(proof);
 return{svPurchaseCommercialProjectionOperationId:value.operationId};
}
function create({guard,store,enabled=false}){
 if(!guard||typeof guard.run!=='function'||!store||typeof store.read!=='function')throw fail();
 return Object.freeze({async process(operationId){
  if(!enabled)throw fail();
  if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId))throw fail();
  if(await store.read('sv_purchase_pending/'+operationId)===null)return{alreadyProcessed:true,projected:false};
  const actor={uid:'sv-labor-service',mode:'server',operation:OPERATION,opId:opId(operationId),input:{operationId}};
  return guard.run(actor,async scope=>{
   const change='sv_purchase_changes/'+operationId;
   const intent=await scope.get(change+'/schema')===4?await scope.get(change):null;
   const selected=intent?.schema===4&&intent.kind==='exterior-close'?ExteriorPlan:Plan;
   let absent=false;
   const plan=await selected.prepare({operationId,read:path=>scope.get(path),exists:async path=>{
    if(path!==F.ROOT||typeof store.exists!=='function')throw fail();
    absent=await store.exists(path)===false;return !absent;
   }});if(plan.alreadyProcessed)return{alreadyProcessed:true,projected:false};
   const snapshots=structuredClone(plan.snapshots),patch=structuredClone(plan.patch);
   scope.beforeCommit(async({readFresh,assertActive})=>{
    if(absent&&await store.exists(F.ROOT)!==false)throw fail();
    // All images are already captured. Drain the current group on failure
    // before releasing the lease and never start the following group.
    const entries=[...snapshots];
    for(let offset=0;offset<entries.length;offset+=4){
     assertActive();
     const checked=await Promise.allSettled(entries.slice(offset,offset+4).map(async([path,before])=>{
      if(F.digest(await readFresh(path))!==F.digest(before))throw fail();
     }));
     const rejected=checked.find(value=>value.status==='rejected');
     if(rejected)throw rejected.reason;
    }
   });
   plans.set(plan,{scope,operationId,patch});
   try{scope.projectPurchaseCommercial(plan);if(plans.has(plan))throw fail();}finally{plans.delete(plan);}
   return{projected:true,operationId};
  });
 }});
}
module.exports=Object.freeze({OPERATION,opId,allowedPath,create,consume,commitClaims});
