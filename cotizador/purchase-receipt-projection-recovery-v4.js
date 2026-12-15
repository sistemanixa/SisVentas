'use strict';
// Internal service only. No registration, client credentials or writer for originals.
const Projector=require('./purchase-commercial-projector');
const Events=require('./purchase-commercial-event-contract');
const {isDeepStrictEqual:same}=require('node:util');
const configs=['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'];
const key=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,160}$/.test(id)&&!['constructor','__proto__','prototype'].includes(id);
const unavailable=()=>Object.assign(Error('La proyección de Compras requiere verificación.'),{code:'SV_PURCHASE_PROJECTION_PENDING'});
function create({store,guard,enabled=false}){
 const projector=Projector.create({store,guard,enabled:enabled===true});
 const read=async path=>{
  const value=await store.read(path);
  if(value===undefined)throw unavailable();
  return value;
 };
 async function fence(){
  const [head,active,pending,...cfg]=await Promise.all(['sv_purchase_head','sv_purchase_commercial_active','sv_purchase_pending',...configs].map(read));
  if(active!==null||pending!==null||cfg.some(v=>v?.ready!==true))throw unavailable();
  if(head!==await read('sv_purchase_head'))throw unavailable();
  return {head,cfg};
 }
 async function consistent(load){
  const before=await fence();
  const result=await load();
  if(!same(before,await fence()))throw unavailable();
  return result;
 }
 async function recover(expected){
  if(enabled!==true)throw unavailable();
  const id=await read('sv_purchase_commercial_active');
  if(expected!==undefined&&expected!==id)throw unavailable();
  if(id===null){await fence();return {status:'idle'};}
  if(!key(id))throw unavailable();
  const [head,pending,req,approval,receipt,change,...cfg]=await Promise.all([
   'sv_purchase_head','sv_purchase_pending','sv_purchase_requests/'+id,'sv_purchase_approvals/'+id,
   'sv_purchase_receipts/'+id,'sv_purchase_changes/'+id,...configs].map(read));
  if(head!==id||!same(pending,{[id]:true})||cfg.some(v=>v?.ready!==false)||
     req?.kind!=='receipt'||approval?.purpose!=='purchase-receipt'||change?.kind!=='commercial-commit'||
     receipt?.committed!==true||receipt.approvalId!==id||!req.actorUid||
     ![req,approval,receipt,change].every(x=>x?.operationId===id&&x.actorUid===req.actorUid))throw unavailable();
  Events.validateIntent(change,id);
  let problem;
  try{await projector.process(id);}catch(e){problem=e;}
  const proof=await read('sv_labor_receipts/'+Projector.opId(id));
  if(proof?.result?.projected!==true||proof.result.operationId!==id||
    !same(receipt,await read('sv_purchase_receipts/'+id))||
    await read('sv_purchase_approval_sources/'+id)!==null)throw problem||unavailable();
  await fence();
  return {status:'projected',operationId:id};
 }
 // Both existing event handlers dispatch by ID. Never replay the business write.
 async function process(id){
  if(enabled!==true||!key(id))throw unavailable();
  const approval=await read('sv_purchase_approvals/'+id);
  if(approval?.purpose!=='purchase-receipt')return projector.process(id);
  if(await read('sv_purchase_pending/'+id)===null){
   const proof=await read('sv_labor_receipts/'+Projector.opId(id));
   if(proof?.result?.projected!==true||proof.result.operationId!==id)throw unavailable();
   return {alreadyProcessed:true};
  }
  await recover(id);
  return {projected:true};
 }
 // Only resume after the issuer has sealed the resolution and released its guard.
 function withIssuer(issuer){
  if(enabled!==true||typeof issuer?.process!=='function')throw unavailable();
  return Object.freeze({async process(resolutionId){
   const result=await issuer.process(resolutionId);
   if(result?.status!=='resolved'||result.operationId!==resolutionId)return result;
   const resolution=await read('sv_purchase_approvals/'+resolutionId);
   if(resolution?.status!=='resolved'||resolution.committed!==true)return result;
   const target=resolution.targetOperationId;
   if(!key(target)||target===resolutionId||resolution.operationId!==resolutionId||resolution.schema!==1)throw unavailable();
   const [request,original,pending]=await Promise.all([
    'sv_purchase_requests/'+resolutionId,'sv_purchase_requests/'+target,'sv_purchase_pending/'+target
   ].map(read));
   if(pending===null)return result;
   if(pending!==true||request?.kind!=='resolve'||request.input?.targetOperationId!==target||
      request.operationId!==resolutionId||original?.operationId!==target||!original.actorUid||
      original.actorUid!==resolution.actorUid||request.actorUid!==resolution.actorUid)throw unavailable();
   if(original.kind==='receipt')await recover(target);
   return result;
  }});
 }
 return Object.freeze({consistent,recover,process,withIssuer});
}
module.exports=Object.freeze({create});
