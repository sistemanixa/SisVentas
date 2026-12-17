'use strict';
const crypto=require('node:crypto'),Authority=require('./purchase-commercial-authority'),Materializer=require('./purchase-approval-materializer'),F=require('./sale-financial-dependencies-model');
// Resolve only known scalar children of a full supplier read within this phase.
async function readSupplierField(snapshots,path,read){
 const match=/^sisventas\/proveedores\/[-A-Za-z0-9_]{1,160}\/(nombre|activo)$/.exec(path);
 if(match){
  const parent=path.slice(0,path.lastIndexOf('/'));
  if(snapshots.has(parent)){
   const row=snapshots.get(parent);
   return row&&typeof row==='object'&&Object.hasOwn(row,match[1])?structuredClone(row[match[1]]??null):null;
  }
 }
 return read(path);
}
const plans=new WeakMap(),commits=new WeakMap(),OPERATION='purchase-commercial-approve';
const fail=()=>Object.assign(Error('No se pudo verificar la aprobación de compra.'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY',statusCode:403});
function rejectionMessage(error){if(error.code==='SV_PURCHASE_LEGACY_PARTIAL_REVIEW'){const line=Number.isSafeInteger(error.line)&&error.line>=0&&error.line<100?' el renglón '+(error.line+1):' el stock y los comprobantes';return 'La operación anterior necesita revisar'+line+'. Abrí esa misma operación; no vuelvas a cargarla.';}return 'La compra cambió o requiere revisar sus materiales y stock. Volvé a abrirla antes de guardar.';}
const opId=id=>'purchase_approval_'+crypto.createHash('sha256').update(id).digest('hex');
function allowedPath(path,id,resolutionTarget){return path==='sv_purchase_approvals/'+id||path==='sv_purchase_approval_sources/'+id||typeof resolutionTarget==='string'&&(path==='sv_purchase_receipts/'+resolutionTarget||path==='sv_purchase_approval_sources/'+resolutionTarget);}
function consume(plan,scope){
 const value=plans.get(plan);if(!value||value.scope!==scope)throw fail();plans.delete(plan);
 const commitProof={};commits.set(commitProof,{operationId:value.operationId,resolutionTarget:value.resolutionTarget,actorUid:scope.actor.uid,fence:scope.lease.fence,opId:scope.lease.opId,digest:scope.lease.digest,patch:structuredClone(value.patch)});
 return{operationId:value.operationId,resolutionTarget:value.resolutionTarget,patch:structuredClone(value.patch),commitProof};
}
function commitClaims(proof,actor,lease,patch){
 const value=commits.get(proof);if(!value||actor.operation!==OPERATION||actor.mode!=='command'||actor.uid!==value.actorUid||lease.actorUid!==value.actorUid||lease.opId!==opId(value.operationId)||value.fence!==lease.fence||value.opId!==lease.opId||value.digest!==lease.digest)throw fail();
 const meaningful=Object.fromEntries(Object.entries(patch).filter(([path])=>path!=='sv_labor_guard'&&path!=='sv_labor_receipts/'+lease.opId));
 if(Object.keys(meaningful).some(path=>!allowedPath(path,value.operationId,value.resolutionTarget))||F.digest(meaningful)!==F.digest(value.patch))throw fail();commits.delete(proof);
 return{svPurchaseCommercialApprovalOperationId:value.operationId,...(value.resolutionTarget?{svPurchaseCommercialResolutionOperationId:value.resolutionTarget}:{})};
}
function create({guard,store,planner,enabled=false,now=Date.now}){
 if(!guard||typeof guard.run!=='function'||!store||typeof store.read!=='function'||typeof planner!=='function')throw fail();
 return Object.freeze({async process(operationId){
  if(!enabled||typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId))throw fail();
  const requestPath='sv_purchase_requests/'+operationId,initial=await store.read(requestPath);
  if(initial?.schema!==1||initial.operationId!==operationId)throw fail();
  // A trusted event may be delivered again after resolution or role retirement.
  // Acknowledge only immutable results; never mint a new capability on replay.
  const sealed=await store.read('sv_purchase_receipts/'+operationId);
  if(sealed!==null){if(sealed.schema!==1||sealed.operationId!==operationId||sealed.actorUid!==initial.actorUid||sealed.approvalId!==operationId||!(sealed.committed===true||sealed.committed===false&&sealed.rejected===true))throw fail();return{approved:sealed.committed,alreadyProcessed:true,operationId,status:sealed.committed?'committed':'resolved'};}
  const issued=await store.read('sv_purchase_approvals/'+operationId);
  if(issued!==null){if(![1,2].includes(issued.schema)||issued.operationId!==operationId||issued.actorUid!==initial.actorUid||issued.status!==undefined&&!['rejected','resolved'].includes(issued.status))throw fail();return{approved:issued.status===undefined,alreadyProcessed:true,operationId,...(issued.status?{status:issued.status}:{})};}
  const access=await Authority.readAuthority({read:path=>store.read(path),request:initial});
  const actor={uid:initial.actorUid,mode:'command',role:access.role,permissionRevision:access.permissionRevision,permissionDigest:access.permissionDigest,claims:{uid:initial.actorUid,...(access.accessVersion!==null?{svAccessVersion:access.accessVersion}:{})},operation:OPERATION,opId:opId(operationId),input:{operationId},recoverReceipt:true};
  return guard.run(actor,async scope=>{
   const snapshots=new Map(),queries=new Map();async function read(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await readSupplierField(snapshots,path,scope.get)));return structuredClone(snapshots.get(path));}
   async function query(path,field,value){const id=JSON.stringify([path,field,value]);if(!queries.has(id))queries.set(id,{path,field,value,rows:structuredClone(await scope.query(path,field,value))});return structuredClone(queries.get(id).rows);}
   const request=await read(requestPath);if(F.digest(request)!==F.digest(initial))throw fail();
   const fresh=await Authority.readAuthority({read,request});if(F.digest(fresh)!==F.digest(access))throw fail();
   const protocol=await read('sv_purchase_protocol/config'),resolving=request.kind==='resolve';if(protocol?.schema!==1||!resolving&&(protocol.ready!==true||await read('sv_purchase_pending')!==null||await read('sv_purchase_commercial_active')!==null)||await read('sv_purchase_receipts/'+operationId)!==null||await read('sv_purchase_approvals/'+operationId)!==null||await read('sv_purchase_approval_sources/'+operationId)!==null)throw fail();
   const stamp=now(),base={schema:1,operationId,actorUid:actor.uid,role:fresh.role,permissionRevision:fresh.permissionRevision,accessVersion:fresh.accessVersion,createdAt:stamp,expiresAt:stamp+60000};
   let result,patch,resolutionTarget;
   if(resolving){
    resolutionTarget=request.input?.targetOperationId;
    if(typeof resolutionTarget!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(resolutionTarget)||resolutionTarget===operationId)throw fail();
    const original=await read('sv_purchase_requests/'+resolutionTarget),receipt=await read('sv_purchase_receipts/'+resolutionTarget);
    if(original?.actorUid!==actor.uid||original.operationId!==resolutionTarget||original.kind==='resolve'||receipt&&(receipt.actorUid!==actor.uid||receipt.operationId!==resolutionTarget))throw fail();
    if(!receipt&&(await read('sv_purchase_pending/'+resolutionTarget)!==null||await read('sv_purchase_commercial_active')===resolutionTarget))throw fail();
    result={approval:{...base,status:'resolved',targetOperationId:resolutionTarget,committed:receipt?.committed===true}};patch={['sv_purchase_approvals/'+operationId]:result.approval};
    if(!receipt){patch['sv_purchase_receipts/'+resolutionTarget]={schema:1,operationId:resolutionTarget,actorUid:actor.uid,approvalId:resolutionTarget,committed:false,rejected:true,message:'El guardado no se realizó. Podés volver a guardar.'};patch['sv_purchase_approval_sources/'+resolutionTarget]=null;}
   }else{
    try{const records=await planner({request:structuredClone(request),read,query,actor:actor.uid,stamp});for(const record of records.records)if(record.path.startsWith('sisventas/listas_materiales/'))await require('./purchase-split-reference-guard').check({recordKey:record.path.split('/')[2],record:record.before,read});result=await Materializer.prepare({operationId,actorUid:actor.uid,authority:fresh,purpose:records.purpose,records:records.records,preconditions:records.preconditions||[],read,stamp,approvalSchema:protocol.approvalSchema??1});}
    catch(error){if(!/^SV_PURCHASE_/.test(error?.code||'')||![400,403,409].includes(error.statusCode))throw error;result={approval:{...base,status:'rejected',message:rejectionMessage(error)}};}
    patch={['sv_purchase_approvals/'+operationId]:result.approval,...(result.privateSource?{['sv_purchase_approval_sources/'+operationId]:result.privateSource}:{})};
   }
   const privateSnapshots=structuredClone(snapshots);
   const privateQueries=structuredClone(queries);
   scope.beforeCommit(async({readFresh,queryFresh})=>{
    const suppliers=new Map();
    // Keep every final read. Only adjacent inventory points share a window.
    const batch=[];
    async function flush(){
     const results=await Promise.allSettled(batch.splice(0).map(async([path,before])=>{
      if(F.digest(await readFresh(path))!==F.digest(before))throw fail();
     }));
     const error=results.find(r=>r.status==='rejected');
     if(error)throw error.reason;
    }
    for(const [path,before]of privateSnapshots){
     if(/^sisventas\/(?:compras_resumen\/)?inventario_operativo\/[-A-Za-z0-9_]{1,160}$/.test(path)){
      batch.push([path,before]);
      if(batch.length===4)await flush();
      continue;
     }
     if(batch.length)await flush();
     const value=await readSupplierField(suppliers,path,readFresh);
     if(F.digest(value)!==F.digest(before))throw fail();
     if(/^sisventas\/proveedores\/[-A-Za-z0-9_]{1,160}$/.test(path))suppliers.set(path,structuredClone(value));
    }
    if(batch.length)await flush();
    for(const q of privateQueries.values())if(F.digest(await queryFresh(q.path,q.field,q.value))!==F.digest(q.rows))throw fail();});
   const ticket=Object.freeze({operationId});plans.set(ticket,{scope,operationId,resolutionTarget,patch:structuredClone(patch)});
   try{scope.issuePurchaseApproval(ticket);if(plans.has(ticket))throw fail();}finally{plans.delete(ticket);}
   return{approved:true,operationId,...(result.approval.status?{status:result.approval.status}:{})};
  });
 }});
}
module.exports=Object.freeze({OPERATION,opId,allowedPath,consume,commitClaims,create});
