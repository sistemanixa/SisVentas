'use strict';
const Graph=require('./sale-delete-target-index');
const Pages=require('./commercial-pages-projections');
const Accounts=require('./client-account-projections');
const Relations=require('./sale-delete-target-projections');
const Financial=require('./sale-financial-dependencies-model');
const SourceShape=require('./purchase-exterior-source-shape');
const {isDeepStrictEqual:same}=require('node:util');
const CONFIGS=['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'];
const OUTPUT=['sv_sale_delete_relations/v1/','sv_commercial_pages/v1/','sv_client_accounts/v1/'];
const validId=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('Los índices de la compra requieren revisión.'),{code:'SV_PURCHASE_COMMERCIAL_PROJECTION',statusCode:409});
// Pure plan only. No stage/commit hook and no authority to change originals.
async function prepare({operationId,read}){
 if(!validId(operationId)||typeof read!=='function')throw fail();
 const snapshots=new Map();
 async function capture(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await read(path)));return structuredClone(snapshots.get(path));}
 const pending=await capture('sv_purchase_pending');
 if(!pending?.[operationId])return{alreadyProcessed:true,patch:{},snapshots};
 if(Object.keys(pending).length!==1||pending[operationId]!==true)throw fail();
 if(await capture('sv_purchase_commercial_active')!==operationId)throw fail();
 const approval=await capture('sv_purchase_approvals/'+operationId),privateSource=await capture('sv_purchase_approval_sources/'+operationId),receipt=await capture('sv_purchase_receipts/'+operationId);
 if(approval?.operationId!==operationId||![1,2].includes(approval.schema)||!validId(approval.actorUid)||!Array.isArray(approval.records)||!approval.records.length||approval.records.length>(approval.schema===2?64:21)||privateSource?.operationId!==operationId||privateSource.actorUid!==approval.actorUid||receipt?.operationId!==operationId||receipt.actorUid!==approval.actorUid||receipt.approvalId!==operationId||receipt.committed!==true)throw fail();
 for(const path of CONFIGS){const config=await capture(path);if(config?.ready!==false)throw fail();}
 const pageConfig=await capture(CONFIGS[1]),accountConfig=await capture(CONFIGS[2]),pageCoverage=await capture('sv_commercial_pages/v1/coverage'),accountCoverage=await capture('sv_client_accounts/v1/coverage/all');
 if(pageConfig.schema!==1||accountConfig.schema!==1||pageCoverage?.ready!==true||accountCoverage?.ready!==true||pageCoverage.schema!==1||accountCoverage.schema!==1||pageCoverage.generation!==pageConfig.generation||accountCoverage.generation!==accountConfig.generation||pageCoverage.sales!==accountCoverage.salesRecords||pageCoverage.payments!==accountCoverage.paymentRecords)throw fail();
 const before=new Map(),after=new Map(),patch={};
 for(const [index,record]of approval.records.entries()){
  const privateRecord=privateSource.originals?.[index];
  if(typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||before.has(record.path)||privateRecord?.path!==record.path||typeof privateRecord.present!=='boolean'||privateRecord.present&&(!privateRecord.value||typeof privateRecord.value!=='object'))throw fail();
  const previous=privateRecord.present?privateRecord.value:null,current=await capture(record.path),inventory=record.path.startsWith('sisventas/inventario_operativo/');
  if(inventory){if((record.graphKey??null)!==null)throw fail();}
  else if(Graph.recordPath(record.path).split('/').at(-1)!==record.graphKey||!same(await capture(Graph.recordPath(record.path)),Graph.image(record.path,previous)))throw fail();
  if((previous===null?null:Financial.sourceDigest(previous))!==(record.beforeSourceHash??null)||(current===null?null:Financial.sourceDigest(current))!==(record.afterSourceHash??null)||record.beforePresent!==(previous!==null))throw fail();
  before.set(record.path,structuredClone(previous));after.set(record.path,current);patch[record.path]=current;
 }
 // The before image is a privileged immutable snapshot captured at approval;
 // the after image is independently read from committed originals and hashed.
 async function raw(path){if(before.has(path))return structuredClone(before.get(path));const value=await capture(path);return CONFIGS.includes(path)?{...value,ready:true}:value;}
 const get=path=>after.has(path)?structuredClone(after.get(path)):capture(path);
 await Pages.augment({patch,raw,get});await Accounts.augment({patch,raw,get,receipt:approval.purpose==='purchase-receipt'});await Relations.augment({patch,raw,get});
 if(approval.purpose==='purchase-receipt')await checkHistory({after,patch,capture,raw,get});
 for(const path of after.keys())delete patch[path];
 if(Object.entries(patch).some(([path,value])=>!OUTPUT.some(prefix=>path.startsWith(prefix))&&!SourceShape.isProjectionEntry(path,value)))throw fail();
 patch['sv_purchase_pending/'+operationId]=null;
 patch.sv_purchase_commercial_active=null;
 patch['sv_purchase_approval_sources/'+operationId]=null;
 for(const path of CONFIGS)patch[path+'/ready']=true;
 return{alreadyProcessed:false,patch,snapshots};
}
async function checkHistory({after,patch,capture,raw,get}){
 // Receipt or Exterior close may change sale costs, but this writer has no history targets.
 // Recompute affected contributions without extending the commit surface.
 if([...after.keys()].some(p=>p.startsWith('sisventas/ventas/'))){
  const config=await capture('sv_client_history_config');
  if(config===null&&await capture('sv_client_history/v1/state')!==null)throw fail();
  if(config!==null){
   const trial=structuredClone(patch);
   await require('./client-history-projections').augment({patch:trial,raw,get,enabled:true});
   if(!same(trial,patch))throw fail();
  }
 }
}
module.exports=Object.freeze({prepare,checkHistory});
