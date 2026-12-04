'use strict';
const crypto=require('node:crypto'),Authority=require('./purchase-commercial-authority'),Materializer=require('./purchase-approval-materializer'),F=require('./sale-financial-dependencies-model');
const plans=new WeakMap(),commits=new WeakMap(),OPERATION='purchase-commercial-approve';
const fail=()=>Object.assign(Error('No se pudo verificar la aprobación de compra.'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY',statusCode:403});
const opId=id=>'purchase_approval_'+crypto.createHash('sha256').update(id).digest('hex');
function allowedPath(path,id){return path==='sv_purchase_approvals/'+id||path==='sv_purchase_approval_sources/'+id;}
function consume(plan,scope){
 const value=plans.get(plan);if(!value||value.scope!==scope)throw fail();plans.delete(plan);
 const commitProof={};commits.set(commitProof,{operationId:value.operationId,actorUid:scope.actor.uid,fence:scope.lease.fence,opId:scope.lease.opId,digest:scope.lease.digest,patch:structuredClone(value.patch)});
 return{operationId:value.operationId,patch:structuredClone(value.patch),commitProof};
}
function commitClaims(proof,actor,lease,patch){
 const value=commits.get(proof);if(!value||actor.operation!==OPERATION||actor.mode!=='command'||actor.uid!==value.actorUid||lease.actorUid!==value.actorUid||lease.opId!==opId(value.operationId)||value.fence!==lease.fence||value.opId!==lease.opId||value.digest!==lease.digest)throw fail();
 const meaningful=Object.fromEntries(Object.entries(patch).filter(([path])=>path!=='sv_labor_guard'&&path!=='sv_labor_receipts/'+lease.opId));
 if(Object.keys(meaningful).some(path=>!allowedPath(path,value.operationId))||F.digest(meaningful)!==F.digest(value.patch))throw fail();commits.delete(proof);
 return{svPurchaseCommercialApprovalOperationId:value.operationId};
}
function create({guard,store,planner,enabled=false,now=Date.now}){
 if(!guard||typeof guard.run!=='function'||!store||typeof store.read!=='function'||typeof planner!=='function')throw fail();
 return Object.freeze({async process(operationId){
  if(!enabled||typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId))throw fail();
  const requestPath='sv_purchase_requests/'+operationId,initial=await store.read(requestPath);
  if(initial?.schema!==1||initial.operationId!==operationId)throw fail();
  const access=await Authority.readAuthority({read:path=>store.read(path),request:initial});
  const actor={uid:initial.actorUid,mode:'command',role:access.role,permissionRevision:access.permissionRevision,permissionDigest:access.permissionDigest,claims:{uid:initial.actorUid,...(access.accessVersion!==null?{svAccessVersion:access.accessVersion}:{})},operation:OPERATION,opId:opId(operationId),input:{operationId},recoverReceipt:true};
  return guard.run(actor,async scope=>{
   const snapshots=new Map();async function read(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await scope.get(path)));return structuredClone(snapshots.get(path));}
   const request=await read(requestPath);if(F.digest(request)!==F.digest(initial))throw fail();
   const fresh=await Authority.readAuthority({read,request});if(F.digest(fresh)!==F.digest(access))throw fail();
   const protocol=await read('sv_purchase_protocol/config');if(protocol?.schema!==1||protocol.ready!==true||await read('sv_purchase_pending')!==null||await read('sv_purchase_commercial_active')!==null||await read('sv_purchase_approvals/'+operationId)!==null||await read('sv_purchase_approval_sources/'+operationId)!==null)throw fail();
   const records=await planner({request:structuredClone(request),read,actor:actor.uid,stamp:now()});
   const result=await Materializer.prepare({operationId,actorUid:actor.uid,authority:fresh,purpose:records.purpose,records:records.records,preconditions:records.preconditions||[],read,stamp:now()});
   const patch={['sv_purchase_approvals/'+operationId]:result.approval,['sv_purchase_approval_sources/'+operationId]:result.privateSource};
   const privateSnapshots=structuredClone(snapshots);
   scope.beforeCommit(async({readFresh})=>{for(const [path,before]of privateSnapshots)if(F.digest(await readFresh(path))!==F.digest(before))throw fail();});
   const ticket=Object.freeze({operationId});plans.set(ticket,{scope,operationId,patch:structuredClone(patch)});
   try{scope.issuePurchaseApproval(ticket);if(plans.has(ticket))throw fail();}finally{plans.delete(ticket);}
   return{approved:true,operationId};
  });
 }});
}
module.exports=Object.freeze({OPERATION,opId,allowedPath,consume,commitClaims,create});
