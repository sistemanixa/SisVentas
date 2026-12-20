'use strict';
const crypto=require('node:crypto'),Authority=require('./purchase-commercial-authority'),Materializer=require('./purchase-approval-materializer'),F=require('./sale-financial-dependencies-model');
// Reuse only complete catalog originals read within this validation phase.
// Preserve every scalar condition in the approval and reread parents before commit.
async function readCatalogField(snapshots,path,read,pending){
 const m=/^(sisventas\/(productos|proveedores)\/[-A-Za-z0-9_]{1,160})\/(?:proveedores\/(0|[1-9][0-9]*)\/)?([a-zA-Z][a-zA-Z0-9_]*)$/.exec(path);
 if(m&&pending?.has(m[1]))await pending.get(m[1]);
 if(!m||!snapshots.has(m[1])||m[4]==='constructor'||m[4]==='prototype')return read(path);
 let row=snapshots.get(m[1]);
 if(m[3]!==undefined){
  if(m[2]!=='productos'||!Array.isArray(row?.proveedores)||!Object.hasOwn(row.proveedores,m[3]))return read(path);
  row=row.proveedores[m[3]];
 }
 if(!row||typeof row!=='object'||Array.isArray(row))return read(path);
 const value=Object.hasOwn(row,m[4])?row[m[4]]:null;
 return value===null||['string','number','boolean'].includes(typeof value)?value:read(path);
}
// Match the projector's financial invariants before issuing a write capability.
// Point reads join the issuer's per-phase snapshot and final validation.
async function checkSaleIndex(records,read,store,limited){
 const before=new Map(),after=new Map();
 for(const item of records){
  before.set(item.path,item.before);
  after.set(item.path,item.after);
 }
 // The issuer verifies eligibility only. Only the projector commits the derived images.
 const patch={};
 const absent=await require('./purchase-commercial-projections').refreshSales({
  before,after,patch,capture:read,
  exists:async path=>{
   if(typeof store.exists!=='function')throw fail();
   const present=await store.exists(path);
   if(typeof present!=='boolean')throw fail();
   return present;
  },
  reject:()=>Object.assign(Error('Revisá la cobertura financiera.'),{code:'SV_PURCHASE_FINANCIAL_REVIEW',statusCode:409})
 });
 if(limited&&Object.keys(patch).length)throw Object.assign(Error('Proyección no disponible.'),{code:'SV_PURCHASE_PROJECTION_UNAVAILABLE',statusCode:409});
 return absent;
}
const plans=new WeakMap(),commits=new WeakMap(),OPERATION='purchase-commercial-approve';
const fail=()=>Object.assign(Error('No se pudo verificar la aprobación de compra.'),{code:'SV_PURCHASE_APPROVAL_CAPABILITY',statusCode:403});
function rejectionMessage(error){if(error.code==='SV_PURCHASE_PROJECTION_UNAVAILABLE')return 'No se guardó la compra. El servicio no puede actualizar el índice financiero de la venta. Avisá a administración.';if(error.code==='SV_PURCHASE_LEGACY_PARTIAL_REVIEW'){const line=Number.isSafeInteger(error.line)&&error.line>=0&&error.line<100?' el renglón '+(error.line+1):' el stock y los comprobantes';return 'La operación anterior necesita revisar'+line+'. Abrí esa misma operación; no vuelvas a cargarla.';}return 'La compra cambió o requiere revisar sus materiales y stock. Volvé a abrirla antes de guardar.';}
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
 function verifyExclusion(protocol,origin,time){
  const c=protocol?.receiptExclusion;
  if(protocol?.schema!==1||protocol.ready!==true||protocol.approvalSchema!==2||
     protocol.paymentHistorySession!==undefined||!c||Object.keys(c).sort().join(',')!=='databaseURL,expiresAt,issuedAt,purpose,schema'||
     c.schema!==1||c.purpose!=='receipt-v3-exclusive'||c.databaseURL!==origin||
     typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(origin)||new URL(origin).origin!==origin||
     !Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt<0||
     c.expiresAt-c.issuedAt>300000||!Number.isSafeInteger(time)||time<c.issuedAt||time>=c.expiresAt)throw fail();
 }
function create({guard,store,planner,databaseOrigin,enabled=false,now=Date.now,paymentHistoryDemo=null}){
 const sessionId=paymentHistoryDemo?.sessionId,sessionCurrent=paymentHistoryDemo?.current;
 if(paymentHistoryDemo!==null&&(typeof sessionId!=='string'||!/^demo-[-A-Za-z0-9_]{8,80}$/.test(sessionId)||
   paymentHistoryDemo.store!==store||typeof paymentHistoryDemo.current!=='function'||typeof paymentHistoryDemo.databaseURL!=='string'||
   !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/\?ns=demo-[-a-z0-9]+$/.test(paymentHistoryDemo.databaseURL)))throw fail();
 const live=()=>{if(paymentHistoryDemo&&sessionCurrent(sessionId)!==true)throw fail();};
 if(!guard||typeof guard.run!=='function'||!store||typeof store.read!=='function'||typeof planner!=='function')throw fail();
 return Object.freeze({async process(operationId){
  if(!enabled||typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId))throw fail();
  live();
  const requestPath='sv_purchase_requests/'+operationId,initial=await store.read(requestPath);
  if(initial?.schema!==1||initial.operationId!==operationId)throw fail();
  // A trusted event may be delivered again after resolution or role retirement.
  // Acknowledge only immutable results; never mint a new capability on replay.
  const sealed=await store.read('sv_purchase_receipts/'+operationId);
  if(sealed!==null){if(sealed.schema!==1||sealed.operationId!==operationId||sealed.actorUid!==initial.actorUid||sealed.approvalId!==operationId||!(sealed.committed===true||sealed.committed===false&&sealed.rejected===true))throw fail();return{approved:sealed.committed,alreadyProcessed:true,operationId,status:sealed.committed?'committed':'resolved'};}
  if(initial.paymentHistorySession!==sessionId&&initial.kind!=='resolve')throw fail();
  const issued=await store.read('sv_purchase_approvals/'+operationId);
  if(issued!==null){if(!issued.status&&issued.paymentHistorySession!==sessionId||![1,2].includes(issued.schema)||issued.operationId!==operationId||issued.actorUid!==initial.actorUid||issued.status!==undefined&&!['rejected','resolved'].includes(issued.status))throw fail();return{approved:issued.status===undefined,alreadyProcessed:true,operationId,...(issued.status?{status:issued.status}:{})};}
  const access=await Authority.readAuthority({read:path=>store.read(path),request:initial});
  const actor={uid:initial.actorUid,mode:'command',role:access.role,permissionRevision:access.permissionRevision,permissionDigest:access.permissionDigest,claims:{uid:initial.actorUid,...(access.accessVersion!==null?{svAccessVersion:access.accessVersion}:{})},operation:OPERATION,opId:opId(operationId),input:{operationId},recoverReceipt:true};
  return guard.run(actor,async scope=>{
   const snapshots=new Map(),queries=new Map();
   // Only this planner invocation shares work. Final checks use fresh providers.
   const pendingReads=new Map(),pendingQueries=new Map();
   async function once(cache,pending,key,load){
    if(cache.has(key))return cache.get(key);
    if(!pending.has(key)){
     const work=load().then(value=>{
      const copy=structuredClone(value);
      cache.set(key,copy);
      return copy;
     }).finally(()=>pending.delete(key));
     pending.set(key,work);
    }
    return pending.get(key);
   }
   async function read(path){
    return structuredClone(await once(snapshots,pendingReads,path,
     ()=>readCatalogField(snapshots,path,scope.get,pendingReads)));
   }
   async function query(path,field,value){
    const id=JSON.stringify([path,field,value]);
    const result=await once(queries,pendingQueries,id,async()=>({
     path,field,value,rows:await scope.query(path,field,value)
    }));
    return structuredClone(result.rows);
   }
   const request=await read(requestPath);if(F.digest(request)!==F.digest(initial))throw fail();
   const fresh=await Authority.readAuthority({read,request});if(F.digest(fresh)!==F.digest(access))throw fail();
   const protocol=await read('sv_purchase_protocol/config'),resolving=request.kind==='resolve';
   if(protocol?.schema!==(sessionId?2:1)||protocol.paymentHistorySession!==sessionId||sessionId&&protocol.approvalSchema!==2||!resolving&&protocol.ready!==true)throw fail();
   // Keep admission and the operation's own empty destinations as separate barriers.
   async function requireAbsent(paths){
    const results=await Promise.allSettled(paths.map(read));
    for(const result of results){
     if(result.status==='rejected')throw result.reason;
     if(result.value!==null)throw fail();
    }
   }
   if(!resolving)await requireAbsent(['sv_purchase_pending','sv_purchase_commercial_active']);
   await requireAbsent(['sv_purchase_receipts/','sv_purchase_approvals/','sv_purchase_approval_sources/'].map(prefix=>prefix+operationId));
   const strict=request.kind==='receipt'&&(databaseOrigin!==undefined||Object.hasOwn(protocol,'receiptExclusion'));
   if(strict){
    verifyExclusion(protocol,databaseOrigin,now());
    if(await read('sisventas/config/stockFlow')!==null)throw fail();
   }
   const stamp=now(),base={schema:1,operationId,actorUid:actor.uid,role:fresh.role,permissionRevision:fresh.permissionRevision,accessVersion:fresh.accessVersion,createdAt:stamp,expiresAt:stamp+60000};
   let result,patch,resolutionTarget,absentIndex=false;
   if(resolving){
    resolutionTarget=request.input?.targetOperationId;
    if(typeof resolutionTarget!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(resolutionTarget)||resolutionTarget===operationId)throw fail();
    const original=await read('sv_purchase_requests/'+resolutionTarget),receipt=await read('sv_purchase_receipts/'+resolutionTarget);
    if(original?.actorUid!==actor.uid||original.operationId!==resolutionTarget||original.kind==='resolve'||receipt&&(receipt.actorUid!==actor.uid||receipt.operationId!==resolutionTarget))throw fail();
    if(!receipt&&(await read('sv_purchase_pending/'+resolutionTarget)!==null||await read('sv_purchase_commercial_active')===resolutionTarget))throw fail();
    result={approval:{...base,status:'resolved',targetOperationId:resolutionTarget,committed:receipt?.committed===true}};patch={['sv_purchase_approvals/'+operationId]:result.approval};
    if(!receipt){patch['sv_purchase_receipts/'+resolutionTarget]={schema:1,operationId:resolutionTarget,actorUid:actor.uid,approvalId:resolutionTarget,committed:false,rejected:true,message:'El guardado no se realizó. Podés volver a guardar.'};patch['sv_purchase_approval_sources/'+resolutionTarget]=null;}
   }else{
    if(sessionId){
     live();
     const I=require('./payment-membership-index'),H=require('./sale-payment-history-invalidation');
     const c=I.validateCoverage(await read(I.COVERAGE_PATH)),h=await read(H.ROOT+'/coverage');
     if(h?.schema!==1||h.ready!==true||h.generation!==c.generation||h.sequence!==c.sequence||
       h.matcherHash!==c.matcherHash||!Number.isSafeInteger(h.revision)||h.revision<1||
       !Number.isSafeInteger(h.saleCount)||h.saleCount<0)throw fail();
    }
    try{const records=await planner({request:structuredClone(request),read,query,actor:actor.uid,stamp});for(const record of records.records)if(record.path.startsWith('sisventas/listas_materiales/'))await require('./purchase-split-reference-guard').check({recordKey:record.path.split('/')[2],record:record.before,read});result=await Materializer.prepare({operationId,actorUid:actor.uid,authority:fresh,purpose:records.purpose,records:records.records,preconditions:records.preconditions||[],read,stamp,approvalSchema:protocol.approvalSchema??1,paymentHistorySession:sessionId});
     absentIndex=await checkSaleIndex(records.records,read,store,databaseOrigin!==undefined);
    }
    catch(error){if(!/^SV_PURCHASE_/.test(error?.code||'')||![400,403,409].includes(error.statusCode))throw error;result={approval:{...base,status:'rejected',message:rejectionMessage(error)}};}
    patch={['sv_purchase_approvals/'+operationId]:result.approval,...(result.privateSource?{['sv_purchase_approval_sources/'+operationId]:result.privateSource}:{})};
   }
   const privateSnapshots=structuredClone(snapshots);
   const privateQueries=structuredClone(queries);
   scope.beforeCommit(async({readFresh,queryFresh})=>{
    if(absentIndex&&await store.exists(F.ROOT)!==false)throw fail();
    let lastProtocol,lastMarker;
    const catalog=new Map();
    // Keep every final read. Group independent points only after access validation. Preserve the catalog parent cache and protocol barriers.
    const batch=[];
    async function flush(){
     const results=await Promise.allSettled(batch.splice(0).map(async([path,before])=>{
      if(F.digest(await readFresh(path))!==F.digest(before))throw fail();
     }));
     const error=results.find(r=>r.status==='rejected');
     if(error)throw error.reason;
    }
    for(const [path,before]of privateSnapshots){
     if((request.kind==='receipt'&&/^(?:sv_purchase_(?:pending|commercial_active|receipts\/[^/]+|approvals\/[^/]+|approval_sources\/[^/]+)|sv_sale_delete_relations\/.+|sisventas\/(?:ordenes|ventas)\/[-A-Za-z0-9_]+)$/.test(path))||/^sisventas\/(?:compras_resumen\/)?inventario_operativo\/[-A-Za-z0-9_]{1,160}$/.test(path)){
      batch.push([path,before]);
      if(batch.length===4)await flush();
      continue;
     }
     if(batch.length)await flush();
     const value=await readCatalogField(catalog,path,readFresh);
     if(path==='sv_purchase_protocol/config')lastProtocol=value;
     if(path==='sisventas/config/stockFlow')lastMarker=value;
     if(F.digest(value)!==F.digest(before))throw fail();
     if(/^sisventas\/(productos|proveedores)\/[-A-Za-z0-9_]{1,160}$/.test(path))catalog.set(path,structuredClone(value));
    }
    if(batch.length)await flush();
    for(const q of privateQueries.values())if(F.digest(await queryFresh(q.path,q.field,q.value))!==F.digest(q.rows))throw fail();
    if(strict&&result.approval.status!=='rejected'){
     if(lastMarker!==null)throw fail();
     verifyExclusion(lastProtocol,databaseOrigin,now());
    }
    live();});
   const ticket=Object.freeze({operationId});plans.set(ticket,{scope,operationId,resolutionTarget,patch:structuredClone(patch)});
   try{scope.issuePurchaseApproval(ticket);if(plans.has(ticket))throw fail();}finally{plans.delete(ticket);}
   return{approved:result.approval.status!=='rejected',operationId,...(result.approval.status?{status:result.approval.status}:{})};
  });
 }});
}
module.exports=Object.freeze({OPERATION,opId,allowedPath,consume,commitClaims,create});
