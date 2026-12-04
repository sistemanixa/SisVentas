(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseApprovedWire=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const fail=()=>Object.assign(Error('La aprobación de compra no es válida.'),{code:'SV_PURCHASE_APPROVAL_INVALID'});
 function rows(value,empty=false,limit=512){const keys=Object.keys(value||{});if(!empty&&!keys.length||keys.length>limit||keys.some((key,index)=>key!==String(index)))throw fail();return keys.map(key=>value[key]);}
 function buildPatch(approval){
  if(![1,2].includes(approval?.schema)||typeof approval.operationId!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(approval.operationId)||typeof approval.actorUid!=='string'||!Number.isSafeInteger(approval.createdAt)||approval.createdAt<=0)throw fail();
  const v3=approval.schema===2,limit=v3?4096:512,targets=rows(approval.targets,false,limit),preconditions=rows(approval.preconditions,true,limit),records=rows(approval.records,false,v3?64:21),patch={},seen=[];
  if(v3&&approval.lastRecordSlot!==String(records.length-1))throw fail();
  if(approval.lastTargetSlot!==String(targets.length-1)||(approval.lastPreconditionSlot??null)!==(preconditions.length?String(preconditions.length-1):null))throw fail();
  for(const list of [targets,preconditions,...(v3?[records]:[])])list.forEach((target,index)=>{if(index?target.previousSlot!==String(index-1):Object.hasOwn(target,'previousSlot'))throw fail();});
  for(const target of targets){
   if(typeof target.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo|compras_resumen)\//.test(target.path)||target.path.split('/').some(key=>!key||['__proto__','prototype','constructor'].includes(key)||/[.#$\[\]\x00-\x1f]/.test(key))||typeof target.present!=='boolean'||target.present&&!['string','number','boolean'].includes(typeof target.value)||typeof target.value==='number'&&!Number.isFinite(target.value)||seen.some(path=>path===target.path||path.startsWith(target.path+'/')||target.path.startsWith(path+'/')))throw fail();
   seen.push(target.path);patch[target.path]=target.present?target.value:null;
  }
  const operationId=approval.operationId,actorUid=approval.actorUid;
  patch['sv_purchase_receipts/'+operationId]={schema:1,operationId,actorUid,approvalId:operationId,committed:true,proofs:{...(v3?{records:Object.fromEntries(records.map((_row,index)=>[String(index),true]))}:{}),targets:Object.fromEntries(targets.map((_row,index)=>[String(index),true])),preconditions:Object.fromEntries(preconditions.map((_row,index)=>[String(index),true]))}};
  patch['sv_purchase_changes/'+operationId]={schema:v3?3:2,kind:'commercial-commit',operationId,actorUid,at:{'.sv':'timestamp'},records:structuredClone(approval.records)};
  patch['sv_purchase_pending/'+operationId]=true;patch.sv_purchase_head=operationId;patch.sv_purchase_commercial_active=operationId;
  for(const path of ['sv_sale_delete_relations/config/ready','sv_commercial_pages_config/ready','sv_client_accounts_config/ready'])patch[path]=false;
  return patch;
 }
 return Object.freeze({buildPatch});
});
