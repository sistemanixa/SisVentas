'use strict';
const Before=require('./purchase-exterior-close-before'),Graph=require('./sale-delete-target-index');
const SourceShape=require('./purchase-exterior-source-shape');
const Contract=require('./purchase-exterior-close-event-contract');
const Pages=require('./commercial-pages-projections'),Accounts=require('./client-account-projections'),Relations=require('./sale-delete-target-projections');
const CONFIGS=['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'];
const OUTPUT=['sv_sale_delete_relations/v1/','sv_commercial_pages/v1/','sv_client_accounts/v1/'];
const fail=()=>Object.assign(Error('Los índices de la compra cerrada requieren revisión.'),{code:'SV_EXTERIOR_PROJECTION_REVIEW',statusCode:409});
async function prepare({operationId,read}){
 if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(operationId)||typeof read!=='function')throw fail();
 const snapshots=new Map();
 async function capture(path){if(!snapshots.has(path))snapshots.set(path,structuredClone(await read(path)));return structuredClone(snapshots.get(path));}
 const pending=await capture('sv_purchase_pending');
 if(!pending?.[operationId])return{alreadyProcessed:true,patch:{},snapshots};
 if(Object.keys(pending).length!==1||pending[operationId]!==true||await capture('sv_purchase_commercial_active')!==operationId)throw fail();
 const intent=await capture('sv_purchase_changes/'+operationId),receipt=await capture('sv_purchase_exterior_receipts/'+operationId);
 try{Contract.validateIntent(intent,operationId);}catch{throw fail();}
 if(!Array.isArray(receipt?.records)||!receipt.records.length||receipt.records.length>64||receipt.lastRecordSlot!==receipt.records.length-1||receipt.schema!==1||receipt.kind!==intent.kind||receipt.flow!==intent.flow||receipt.operationId!==operationId||receipt.actorUid!==intent.actorUid||receipt.listKey!==intent.listKey||receipt.inputHash!==intent.inputHash||receipt.beforeRevision!==intent.draft.beforeRevision||receipt.afterRevision!==intent.draft.afterRevision||receipt.at!==intent.at||receipt.committed!==true)throw fail();
 for(const path of CONFIGS)if((await capture(path))?.ready!==false)throw fail();
 const pg=await capture(CONFIGS[1]),ac=await capture(CONFIGS[2]),pc=await capture('sv_commercial_pages/v1/coverage'),cc=await capture('sv_client_accounts/v1/coverage/all');
 if(pg.schema!==1||ac.schema!==1||pc?.schema!==1||cc?.schema!==1||pc.ready!==true||cc.ready!==true||pc.generation!==pg.generation||cc.generation!==ac.generation||pc.sales!==cc.salesRecords||pc.payments!==cc.paymentRecords)throw fail();
 const before=new Map(),after=new Map(),patch={};
 let targetCount=0;
 for(const [slot,record]of receipt.records.entries()){
  if(record.slot!==slot||before.has(record.path)||receipt.proofs?.records?.[slot]!==true)throw fail();
  if(!Array.isArray(record.targets)||record.targets.length>4096||(targetCount+=record.targets.length)>6144)throw fail();
  const current=await capture(record.path),graph=record.path?.startsWith('sisventas/inventario_operativo/')?null:await capture(Graph.recordPath(record.path));
  const previous=Before.reconstruct({operationId,record,current,graph});
  before.set(record.path,previous);after.set(record.path,current);patch[record.path]=current;
 }
 const draft=await capture('sv_purchase_exterior_drafts/'+intent.listKey);
 if(draft?.status!=='committed'||draft.operationId!==operationId||draft.revision!==intent.draft?.afterRevision||draft.actorUid!==intent.actorUid)throw fail();
 async function raw(path){if(before.has(path))return structuredClone(before.get(path));const value=await capture(path);return CONFIGS.includes(path)?{...value,ready:true}:value;}
 const get=path=>after.has(path)?structuredClone(after.get(path)):capture(path);
 await Pages.augment({patch,raw,get});await Accounts.augment({patch,raw,get});await Relations.augment({patch,raw,get});
 await require('./purchase-commercial-projections').checkHistory({after,patch,capture,raw,get});
 for(const path of after.keys())delete patch[path];
 Object.assign(patch,SourceShape.patchForChanges([...after].map(([path,after])=>({path,after}))));
 if(Object.entries(patch).some(([path,value])=>!OUTPUT.some(prefix=>path.startsWith(prefix))&&!SourceShape.isProjectionEntry(path,value)))throw fail();
 patch['sv_purchase_pending/'+operationId]=null;patch.sv_purchase_commercial_active=null;
 for(const path of CONFIGS)patch[path+'/ready']=true;
 return{alreadyProcessed:false,patch,snapshots};
}
module.exports=Object.freeze({prepare});
