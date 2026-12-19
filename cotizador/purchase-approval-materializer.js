'use strict';
const Operational=require('./operational-read-model'),Graph=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model'),Manifest=require('./purchase-scalar-manifest'),Contract=require('./purchase-approval-contract');
const fail=()=>Object.assign(Error('Los originales o sus resúmenes de compra cambiaron.'),{code:'SV_PURCHASE_APPROVAL_ORIGINAL',statusCode:409});
function scalarAt(root,relative){let value=root;for(const part of relative.split('/'))value=value?.[part];if(value==null)return{present:false};if(typeof value==='object')throw fail();return{present:true,value};}
async function prepare({operationId,actorUid,authority,purpose,records,preconditions=[],read,stamp,approvalSchema=1,paymentHistorySession}){
 if(!Array.isArray(records)||!records.length||records.length>(approvalSchema===2?64:21)||typeof read!=='function')throw fail();
 const limit=approvalSchema===2?4096:512;
 const cancellation=purpose==='purchase-costs'&&records.some(r=>typeof r?.path==='string'&&r.path.startsWith('sisventas/listas_materiales/')&&
  (r.after?.cancelacionExteriorAplicada===operationId||r.before?.cancelacionExteriorPendiente&&r.after?.recuperacionesCompra?.[r.before.cancelacionExteriorPendiente.id]));
 const originals=[],sources={},targets=[],coordinates=[],conditions=new Map(),seen=new Set();
 const config=await read(Graph.CONFIG),coverage=await read(Graph.ROOT+'/coverage');Graph.validateConfig(config,Graph.validateCoverage(coverage));
 if(preconditions.length)Manifest.conditions(preconditions,limit);
 for(const condition of preconditions){const value=await read(condition.path);if(condition.present?F.digest(value)!==F.digest(condition.value):value!==null)throw fail();conditions.set(condition.path,structuredClone(condition));}
 for(const record of records){
  if(typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||seen.has(record.path))throw fail();seen.add(record.path);
  const current=await read(record.path);if(F.sourceDigest(current)!==F.sourceDigest(record.before))throw fail();
  const before=F.normalizeRtdb(record.before??null),domain=record.path.split('/')[1],operational=domain==='inventario_operativo';
  let after=record.after===null?null:{...structuredClone(record.after),_svPurchaseOperation:operationId};
  if(domain==='ventas'&&purpose==='purchase-receipt'&&after!==null&&F.sourceDigest(before)!==F.sourceDigest(record.after)){
   const revision=before?._svReadRevision??0;
   if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw fail();
   after._svReadRevision=revision+1;after._svReadOperation=operationId;
  }
  // Sales survive order deletion, but are outside Operational revision handling.
  if(domain==='ventas'&&purpose==='purchase-delete'&&after!==null&&F.sourceDigest(before)!==F.sourceDigest(record.after)){
   const revision=before?._svReadRevision??0;
   if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw fail();
   after._svReadRevision=revision+1;after._svReadOperation=operationId;
  }
  originals.push(before===null?{path:record.path,present:false}:{path:record.path,present:true,value:before});
  if(Operational.domains.includes(domain)){
   const operationalConfig=await read('sv_operational_read_config');if(operationalConfig?.schema!==1||operationalConfig.ready!==true)throw fail();
   const summaryPath=record.path.replace('sisventas/','sisventas/compras_resumen/'),oldSummary=await read(summaryPath),expected=before===null?null:Operational.summary(domain,before);
   if(F.sourceDigest(oldSummary)!==F.sourceDigest(expected))throw fail();
   const prepared=Operational.plan(record.path,before,after,operationId);after=F.normalizeRtdb(prepared[record.path]);
   targets.push(...Manifest.diff(summaryPath,oldSummary,prepared[summaryPath],limit));sources[summaryPath]=oldSummary;
  }
  const ownTargets=Manifest.diff(record.path,before,after,limit);targets.push(...ownTargets);sources[record.path]=before;
  const coordinate={path:record.path,kind:operational?'operational':'graph',graphKey:operational?null:Graph.recordPath(record.path).split('/').at(-1),beforePresent:before!==null,beforeSourceHash:before===null?null:F.sourceDigest(before),afterSourceHash:after===null?null:F.sourceDigest(after)};
  // A concurrent link may change sale metadata before its graph image advances.
  if(operational||(domain==='ventas'&&purpose!=='purchase-receipt')){
   for(const target of ownTargets)conditions.set(target.path,{path:target.path,...scalarAt(before,target.path.slice(record.path.length+1))});
  }
  if(cancellation&&domain==='ventas'){
   // The cancellation reads these links without necessarily overwriting them.
   for(const field of ['listaMaterialesId','compraEstado'])conditions.set(record.path+'/'+field,{path:record.path+'/'+field,...scalarAt(before,field)});
  }
  if(operational){
   coordinate.beforeRevision=before?.[Operational.revision]??0;coordinate.afterRevision=coordinate.beforeRevision+1;
   for(const field of ['general','reservado','enCompra',Operational.revision])conditions.set(record.path+'/'+field,{path:record.path+'/'+field,...scalarAt(before,field)});
  }else if(F.sourceDigest(await read(Graph.recordPath(record.path)))!==F.sourceDigest(Graph.image(record.path,before)))throw fail();
  coordinates.push(coordinate);
 }
 for(const target of targets.filter(target=>target.path.startsWith('sisventas/compras_resumen/inventario_operativo/'))){const recordPath=target.path.split('/').slice(0,4).join('/');conditions.set(target.path,{path:target.path,...scalarAt(sources[recordPath],target.path.slice(recordPath.length+1))});}
 // Bind every scalar replaced by a cancellation or clean receipt, including
 // sale costs and mirrors. Graph evidence still covers the original records.
 if(cancellation||(purpose==='purchase-receipt'&&coordinates.some(c=>c.kind==='operational'&&Object.hasOwn(sources[c.path]||{},'stockFlowRevision')))){
  for(const {path} of targets){
   if(conditions.has(path))continue;
   const parts=path.split('/'),depth=parts[1]==='compras_resumen'?4:3;
   const source=parts.slice(0,depth).join('/');
   if(!Object.hasOwn(sources,source))throw fail();
   conditions.set(path,{path,...scalarAt(sources[source],parts.slice(depth).join('/'))});
  }
  // Keep OLD and NEW aligned while retaining extra read-only conditions.
  const ordered=targets.map(t=>conditions.get(t.path)),extra=[...conditions.values()];
  conditions.clear();
  for(const condition of [...ordered,...extra])conditions.set(condition.path,condition);
 }
 const approval=Contract.create({operationId,actorUid,authority,purpose,targets,records:coordinates,preconditions:[...conditions.values()],stamp,schema:approvalSchema,paymentHistorySession});
 return{approval,privateSource:{operationId,actorUid,originals}};
}
module.exports=Object.freeze({prepare});
