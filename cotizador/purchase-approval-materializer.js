'use strict';
const Operational=require('../js/core/operational-read-model'),Graph=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model'),Manifest=require('./purchase-scalar-manifest'),Contract=require('./purchase-approval-contract');
const fail=()=>Object.assign(Error('Los originales o sus resúmenes de compra cambiaron.'),{code:'SV_PURCHASE_APPROVAL_ORIGINAL',statusCode:409});
function scalarAt(root,relative){let value=root;for(const part of relative.split('/'))value=value?.[part];if(value==null)return{present:false};if(typeof value==='object')throw fail();return{present:true,value};}
async function prepare({operationId,actorUid,authority,purpose,records,preconditions=[],read,stamp}){
 if(!Array.isArray(records)||!records.length||records.length>21||typeof read!=='function')throw fail();
 const originals={},sources={},targets=[],coordinates=[],conditions=new Map(),seen=new Set();
 const config=await read(Graph.CONFIG),coverage=await read(Graph.ROOT+'/coverage');Graph.validateConfig(config,Graph.validateCoverage(coverage));
 if(preconditions.length)Manifest.conditions(preconditions);
 for(const condition of preconditions){const value=await read(condition.path);if(condition.present?F.digest(value)!==F.digest(condition.value):value!==null)throw fail();conditions.set(condition.path,structuredClone(condition));}
 for(const record of records){
  if(typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||seen.has(record.path))throw fail();seen.add(record.path);
  const current=await read(record.path);if(F.sourceDigest(current)!==F.sourceDigest(record.before))throw fail();
  const before=F.normalizeRtdb(record.before??null),domain=record.path.split('/')[1],operational=domain==='inventario_operativo';
  let after=record.after===null?null:{...structuredClone(record.after),_svPurchaseOperation:operationId};
  originals[record.path]=before;
  if(Operational.domains.includes(domain)){
   const operationalConfig=await read('sv_operational_read_config');if(operationalConfig?.schema!==1||operationalConfig.ready!==true)throw fail();
   const summaryPath=record.path.replace('sisventas/','sisventas/compras_resumen/'),oldSummary=await read(summaryPath),expected=before===null?null:Operational.summary(domain,before);
   if(F.sourceDigest(oldSummary)!==F.sourceDigest(expected))throw fail();
   const prepared=Operational.plan(record.path,before,after,operationId);after=F.normalizeRtdb(prepared[record.path]);
   targets.push(...Manifest.diff(summaryPath,oldSummary,prepared[summaryPath]));sources[summaryPath]=oldSummary;
  }
  const ownTargets=Manifest.diff(record.path,before,after);targets.push(...ownTargets);sources[record.path]=before;
  const coordinate={path:record.path,kind:operational?'operational':'graph',graphKey:operational?null:Graph.recordPath(record.path).split('/').at(-1),beforePresent:before!==null,beforeSourceHash:before===null?null:F.sourceDigest(before),afterSourceHash:after===null?null:F.sourceDigest(after)};
  if(operational){
   coordinate.beforeRevision=before?.[Operational.revision]??0;coordinate.afterRevision=coordinate.beforeRevision+1;
   for(const target of ownTargets)conditions.set(target.path,{path:target.path,...scalarAt(before,target.path.slice(record.path.length+1))});
   for(const field of ['general','reservado','enCompra',Operational.revision])conditions.set(record.path+'/'+field,{path:record.path+'/'+field,...scalarAt(before,field)});
  }else if(F.sourceDigest(await read(Graph.recordPath(record.path)))!==F.sourceDigest(Graph.image(record.path,before)))throw fail();
  coordinates.push(coordinate);
 }
 for(const target of targets.filter(target=>target.path.startsWith('sisventas/compras_resumen/inventario_operativo/'))){const recordPath=target.path.split('/').slice(0,4).join('/');conditions.set(target.path,{path:target.path,...scalarAt(sources[recordPath],target.path.slice(recordPath.length+1))});}
 const approval=Contract.create({operationId,actorUid,authority,purpose,targets,records:coordinates,preconditions:[...conditions.values()],stamp});
 const receipt={schema:1,operationId,actorUid,approvalId:operationId,committed:true,proofs:{targets:Object.fromEntries(targets.map((_target,index)=>[String(index),true])),preconditions:Object.fromEntries(approval.preconditions.map((_condition,index)=>[String(index),true]))}};
 const intent={schema:2,kind:'commercial-commit',operationId,actorUid,at:stamp,records:coordinates};
 approval.patch={...Manifest.patch(targets),['sv_purchase_receipts/'+operationId]:receipt,['sv_purchase_changes/'+operationId]:intent,['sv_purchase_pending/'+operationId]:true,sv_purchase_head:operationId,sv_purchase_commercial_active:operationId,'sv_sale_delete_relations/config/ready':false,'sv_commercial_pages_config/ready':false,'sv_client_accounts_config/ready':false};
 return{approval,privateSource:{operationId,actorUid,originals}};
}
module.exports=Object.freeze({prepare});
