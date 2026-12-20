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
async function prepare({operationId,read,exists}){
 if(!validId(operationId)||typeof read!=='function')throw fail();
 const snapshots=new Map();
 async function capture(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await read(path)));return structuredClone(snapshots.get(path));}
 // Independent reads in this lease only. Drain the group before releasing on error.
 async function group(paths){
  const rows=await Promise.allSettled(paths.map(capture));
  const error=rows.find(r=>r.status==='rejected');if(error)throw error.reason;
  return rows.map(r=>r.value);
 }
 const pending=await capture('sv_purchase_pending');
 if(!pending?.[operationId])return{alreadyProcessed:true,patch:{},snapshots};
 if(Object.keys(pending).length!==1||pending[operationId]!==true)throw fail();
 if(await capture('sv_purchase_commercial_active')!==operationId)throw fail();
 const [approval,privateSource,receipt]=await group(['sv_purchase_approvals/','sv_purchase_approval_sources/','sv_purchase_receipts/'].map(prefix=>prefix+operationId));
 if(approval?.operationId!==operationId||![1,2].includes(approval.schema)||!validId(approval.actorUid)||!Array.isArray(approval.records)||!approval.records.length||approval.records.length>(approval.schema===2?64:21)||privateSource?.operationId!==operationId||privateSource.actorUid!==approval.actorUid||receipt?.operationId!==operationId||receipt.actorUid!==approval.actorUid||receipt.approvalId!==operationId||receipt.committed!==true)throw fail();
 const configs=await group(CONFIGS);
 if(configs.some(config=>config?.ready!==false))throw fail();
 const [,pageConfig,accountConfig]=configs;
 const [pageCoverage,accountCoverage]=await group(['sv_commercial_pages/v1/coverage','sv_client_accounts/v1/coverage/all']);
 if(pageConfig.schema!==1||accountConfig.schema!==1||pageCoverage?.ready!==true||accountCoverage?.ready!==true||pageCoverage.schema!==1||accountCoverage.schema!==1||pageCoverage.generation!==pageConfig.generation||accountCoverage.generation!==accountConfig.generation||pageCoverage.sales!==accountCoverage.salesRecords||pageCoverage.payments!==accountCoverage.paymentRecords)throw fail();
 const before=new Map(),after=new Map(),patch={};
 // Validate every destination before dispatching any reads for this group.
 const paths=new Set(),entries=[];
 for(const [index,record]of approval.records.entries()){
  const privateRecord=privateSource.originals?.[index];
  if(typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||paths.has(record.path)||privateRecord?.path!==record.path||typeof privateRecord.present!=='boolean'||privateRecord.present&&(!privateRecord.value||typeof privateRecord.value!=='object'))throw fail();
  const inventory=record.path.startsWith('sisventas/inventario_operativo/');
  const graph=inventory?null:Graph.recordPath(record.path);
  if((inventory?null:graph.split('/').at(-1))!==(record.graphKey??null))throw fail();
  paths.add(record.path);
  entries.push({record,graph,previous:privateRecord.present?privateRecord.value:null});
 }
 // Preserve snapshot order even when the independent point reads finish out of order.
 const inputs=entries.flatMap(({record,graph})=>graph?[record.path,graph]:[record.path]);
 for(let n=0;n<inputs.length;n+=4){
  const batch=inputs.slice(n,n+4);
  const results=await Promise.allSettled(batch.map(async path=>read(path)));
  for(const [j,result]of results.entries()){
   if(result.status==='rejected')throw result.reason;
   snapshots.set(batch[j],structuredClone(result.value));
  }
 }
 for(const {record,graph,previous}of entries){
  const current=structuredClone(snapshots.get(record.path));
  if(graph&&!same(snapshots.get(graph),Graph.image(record.path,previous)))throw fail();
  if((previous===null?null:Financial.sourceDigest(previous))!==(record.beforeSourceHash??null)||(current===null?null:Financial.sourceDigest(current))!==(record.afterSourceHash??null)||record.beforePresent!==(previous!==null))throw fail();
  before.set(record.path,structuredClone(previous));after.set(record.path,current);patch[record.path]=current;
 }
 // The before image is a privileged immutable snapshot captured at approval;
 // the after image is independently read from committed originals and hashed.
 async function raw(path){if(before.has(path))return structuredClone(before.get(path));const value=await capture(path);return CONFIGS.includes(path)?{...value,ready:true}:value;}
 const get=path=>after.has(path)?structuredClone(after.get(path)):capture(path);
 await Pages.augment({patch,raw,get});await Accounts.augment({patch,raw,get,receipt:approval.purpose==='purchase-receipt'});await Relations.augment({patch,raw,get});
 if(approval.purpose==='purchase-receipt')await checkHistory({after,patch,capture,raw,get});
 await refreshSales({before,after,capture,patch,exists});
 for(const path of after.keys())delete patch[path];
 if(Object.entries(patch).some(([path,value])=>!financialPath(path)&&!OUTPUT.some(prefix=>path.startsWith(prefix))&&!SourceShape.isProjectionEntry(path,value)))throw fail();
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
// A purchase can refresh a sale, never replace its financial identity.
// Capture both old index images under the same fence as the approved sale.
async function refreshSales({before,after,capture,patch,exists,reject=fail}){
 const sales=[...after.keys()].filter(path=>path.startsWith('sisventas/ventas/'));
 if(!sales.length)return false;
 const root=Financial.ROOT,coveragePath=root+'/coverage';
 const stored=await capture(coveragePath);
 if(stored===null){
  if(exists){
   if(await exists(root)!==false)throw reject();
  }else if(await capture(root)!==null)throw reject();
  return true;
 }
 let coverage;
 try{coverage=Financial.validateCoverage(stored);}
 catch(error){if(error.code==='SV_SALE_FINANCIAL_INCOMPLETE')throw reject();throw error;}
 if(coverage.unresolved!==0||!Number.isSafeInteger(coverage.revision+1))throw reject();
 let changed=false;
 for(const path of sales){
  const old=Financial.image(path,before.get(path)),next=Financial.image(path,after.get(path));
  if(!old||!next||!same({...old,sourceHash:next.sourceHash},next))throw reject();
  const record=root+'/records/'+Financial.digest(path),summary=root+'/sales/'+old.saleKey;
  const previous={generation:coverage.generation,sourceHash:old.sourceHash};
  const [saved,index]=await Promise.all([capture(record),capture(summary)]);
  if(!same(saved,old)||!same(index,previous))throw reject();
  if(old.sourceHash===next.sourceHash)continue;
  patch[record]=next;
  patch[summary]={...previous,sourceHash:next.sourceHash};
  changed=true;
 }
 // Sales do not contribute to the counters for payments and commissions.
 if(changed){
  patch[coveragePath]={...coverage,revision:coverage.revision+1};
 }
 return false;
}
function financialPath(path){
 return /^sv_sale_financial_dependencies\/v1\/(?:coverage|sales\/[-A-Za-z0-9_]{1,160}|records\/[a-f0-9]{64})$/.test(path);
}
module.exports=Object.freeze({refreshSales,financialPath,prepare,checkHistory});
