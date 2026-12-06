'use strict';
// Shared S4 expressions. The installer must close all DTOs and install every
// arithmetic/matrix validator before using sourceLeaf; this module adds no grant.
const Fence=require('../../cotizador/labor-fence-policy');
const N=require('./purchase-exterior-close-number-rules.cjs');
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
const c=(s,k)=>s+".child('"+k+"')",v=(s,k)=>c(s,k)+'.val()';
const configs=['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'];
function create({identity,pointerPathsValidated=false}){
 if(typeof pointerPathsValidated!=='boolean')throw new TypeError('Expected trusted offline pointer validation option');
 if(typeof identity!=='string'||!identity.length||identity.trim()==='true')throw new TypeError('Missing reviewed admin authority');
 function envelope({post,operationId,intent:intentExpression,receipt:receiptExpression}){
  const op=operationId,intent=intentExpression||post+".child('sv_purchase_changes').child("+op+')',receipt=receiptExpression||post+".child('sv_purchase_exterior_receipts').child("+op+')';
  const key=v(intent,'listKey'),before="root.child('sv_purchase_exterior_drafts').child("+key+')',after=post+".child('sv_purchase_exterior_drafts').child("+key+')',source="root.child('sisventas/listas_materiales').child("+key+')';
  return and([identity,'auth != null && auth.token.svLaborService !== true',Fence.permissionsIdle,
   "root.child('sv_purchase_protocol/config/schema').val() === 1","root.child('sv_purchase_protocol/config/approvalSchema').val() === 2","root.child('sv_purchase_protocol/config/ready').val() === true","root.child('sv_purchase_protocol/config/exteriorDirectSchema').val() === 1",N.integer("root.child('sv_permisos/admin/indiceRevision')"),
   "!root.child('sv_purchase_exterior_receipts').child("+op+').exists()',"!root.child('sv_purchase_changes').child("+op+').exists()',"!root.child('sv_purchase_pending').exists()","!root.child('sv_purchase_commercial_active').exists()",
   op+".matches(/^[A-Za-z0-9_-]{8,160}$/)",v(intent,'schema')+' === 4',v(intent,'kind')+" === 'exterior-close'",v(intent,'flow')+" === 'exterior-direct'",v(intent,'operationId')+' === '+op,v(intent,'actorUid')+' === auth.uid',v(intent,'at')+' === now',
   v(intent,'permissionRevision')+" === root.child('sv_permisos/admin/indiceRevision').val()",c(intent,'inputHash')+'.isString()',v(intent,'inputHash')+'.matches(/^[a-f0-9]{64}$/)',
   "(root.child('sv_access_resets').child(auth.uid).child('version').exists() ? "+v(intent,'accessVersion')+" === root.child('sv_access_resets').child(auth.uid).child('version').val() : !"+c(intent,'accessVersion')+'.exists())',
   v(receipt,'schema')+' === 1',v(receipt,'kind')+' === '+v(intent,'kind'),v(receipt,'flow')+' === '+v(intent,'flow'),v(receipt,'operationId')+' === '+op,v(receipt,'actorUid')+' === auth.uid',v(receipt,'listKey')+' === '+key,v(receipt,'inputHash')+' === '+v(intent,'inputHash'),v(receipt,'at')+' === now',v(receipt,'committed')+' === true',
   v(receipt,'costAuthority')+" === 'declared-landed-lot-admin'",v(receipt,'reason')+" === 'Cierre de compra con importes finales confirmados'",
   N.integer(c(receipt,'stamp'),1),v(receipt,'stamp')+' <= now',v(receipt,'stamp')+' >= now - 60000',
   v(before,'schema')+' === 1',v(before,'flow')+" === 'exterior-direct'",v(before,'status')+" === 'draft'",N.integer(c(before,'revision'),1,N.MAX-1),v(receipt,'beforeRevision')+' === '+v(before,'revision'),v(receipt,'afterRevision')+' === '+v(before,'revision')+' + 1',v(intent,'draft/beforeRevision')+' === '+v(before,'revision'),v(intent,'draft/afterRevision')+' === '+v(receipt,'afterRevision'),
   source+'.exists()',v(before,'sourceReadRevision')+' === ('+c(source,'_svReadRevision')+'.exists() ? '+v(source,'_svReadRevision')+' : 0)',
   v(after,'schema')+' === 1',v(after,'flow')+" === 'exterior-direct'",v(after,'status')+" === 'committed'",v(after,'revision')+' === '+v(receipt,'afterRevision'),v(after,'operationId')+' === '+op,v(after,'actorUid')+' === auth.uid',v(after,'updatedAt')+' === now',v(after,'sourceReadRevision')+' === '+v(before,'sourceReadRevision'),v(after,'simulator/complete')+' === true',
   "root.child('sv_sale_delete_relations/config/schema').val() === 2","root.child('sv_sale_delete_relations/config/writerSchema').val() === 1",
   ...configs.flatMap(path=>["root.child('"+path+"/ready').val() === true",post+".child('"+path+"/ready').val() === false"]),
   post+".child('sv_purchase_pending').child("+op+').val() === true',post+".child('sv_purchase_commercial_active').val() === "+op,post+".child('sv_purchase_head').val() === "+op,
   N.integer(c(receipt,'lastRecordSlot'),0,63),c(receipt,'records/0')+'.exists()',
   c(receipt,'proofs/records/0')+'.val() === true',c(receipt,'proofs/records')+'.child('+v(receipt,'lastRecordSlot')+" + '').val() === true"
  ]);
 }
 function recordProof({post,intent,receipt,record,proof,proofKey}){
  const slot=v(record,'slot'),source="root.child("+v(record,'path')+')',after=post+'.child('+v(record,'path')+')',graph="root.child('sv_sale_delete_relations/v1/records').child("+v(record,'graphKey')+')';
  return and([proof+'.val() === true',N.integer(c(record,'slot'),0,63),proofKey+" === "+slot+" + ''",slot+' <= '+v(receipt,'lastRecordSlot'),
   v(record,'path')+" === 'sisventas/' + "+v(record,'domain')+" + '/' + "+v(record,'key'),v(record,'beforePresent')+' === '+source+'.exists()',N.integer(c(record,'beforeRevision'),0,N.MAX-1),N.integer(c(record,'afterRevision'),1),v(record,'beforeRevision')+' === ('+c(source,'_svReadRevision')+'.exists() ? '+v(source,'_svReadRevision')+' : 0)',v(record,'afterRevision')+' === '+v(record,'beforeRevision')+' + 1',
   after+'.exists()',v(after,'_svReadRevision')+' === '+v(record,'afterRevision'),v(after,'_svReadOperation')+' === '+v(intent,'operationId'),v(after,'_svPurchaseOperation')+' === '+v(intent,'operationId'),
   or([and([v(record,'domain')+" === 'inventario_operativo'",'!'+c(record,'graphKey')+'.exists()','!'+c(record,'beforeSourceHash')+'.exists()']),and([v(record,'domain')+" !== 'inventario_operativo'",or([and(['!'+source+'.exists()',v(record,'domain')+" === 'ordenes'",'!'+graph+'.exists()','!'+c(record,'beforeSourceHash')+'.exists()']),and([source+'.exists()',v(graph,'schema')+' === 2',v(graph,'path')+' === '+v(record,'path'),v(graph,'key')+' === '+v(record,'key'),v(graph,'domain')+' === '+v(record,'domain'),v(graph,'sourceHash')+' === '+v(record,'beforeSourceHash')])])])]),
   c(receipt,'recordsByPath')+'.child('+v(record,'path')+').child(\'slot\').val() === '+slot,
   or([slot+' === 0',c(receipt,'proofs/records')+'.child(('+slot+" - 1) + '').val() === true"]),
   N.integer(c(record,'lastTargetSlot'),0,4095),N.integer(c(record,'targetPrefix'),1,6144),or([and([slot+' === 0',v(record,'targetPrefix')+' === '+v(record,'lastTargetSlot')+' + 1']),and([slot+' > 0',v(record,'targetPrefix')+' === '+c(receipt,'records')+'.child(('+slot+" - 1) + '').child('targetPrefix').val() + "+v(record,'lastTargetSlot')+' + 1'])]),
   c(receipt,'proofs/targets')+'.child('+slot+" + '').child('0').val() === true",c(receipt,'proofs/targets')+'.child('+slot+" + '').child("+v(record,'lastTargetSlot')+" + '').val() === true"
  ]);
 }
 function targetProof({post,intent,receipt,record,target,proof,recordKey,targetKey,policy}){
  if(typeof policy!=='function')throw new TypeError('Missing bound target policy');
  const slot=v(target,'targetSlot'),recordSlot=v(record,'slot'),actual='('+v(target,'summary')+" === true ? 'sisventas/compras_resumen/' + "+v(record,'domain')+" + '/' + "+v(record,'key')+" : "+v(record,'path')+") + '/' + "+v(target,'path'),lookup=c(receipt,'targetsByPath')+'.child('+actual+')';
  return and([proof+'.val() === true',recordKey+' === '+recordSlot+" + ''",targetKey+' === '+slot+" + ''",N.integer(c(target,'targetSlot'),0,4095),slot+' <= '+v(record,'lastTargetSlot'),v(lookup,'recordSlot')+' === '+recordSlot,v(lookup,'targetSlot')+' === '+slot,
   c(receipt,'proofs/records')+'.child('+recordSlot+" + '').val() === true",
   or([slot+' === 0',c(receipt,'proofs/targets')+'.child('+recordSlot+" + '').child(("+slot+" - 1) + '').val() === true"]),policy({post,intent,receipt,record,target})]);
 }
 function sourceLeaf(parts){
  const post='newData'+'.parent()'.repeat(parts.length),op=post+".child('sv_purchase_commercial_active').val()",receipt=post+".child('sv_purchase_exterior_receipts').child("+op+')',intent=post+".child('sv_purchase_changes').child("+op+')';
  const path=parts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),lookup=c(receipt,'targetsByPath')+'.child('+path+')',r=v(lookup,'recordSlot'),t=v(lookup,'targetSlot'),record=c(receipt,'records')+'.child('+r+" + '')",target=c(record,'targets')+'.child('+t+" + '')";
  const actual='('+v(target,'summary')+" === true ? 'sisventas/compras_resumen/' + "+v(record,'domain')+" + '/' + "+v(record,'key')+' : '+v(record,'path')+") + '/' + "+v(target,'path');
  // A new positive receipt can only be created through envelope(), which owns
  // identity and DTO validation. Proof validators own all numeric slot types.
  return and(['!data.hasChildren()','!newData.hasChildren()',"!root.child('sv_purchase_exterior_receipts').child("+op+').exists()',...(pointerPathsValidated?[]:[v(receipt,'committed')+' === true',v(intent,'schema')+' === 4','('+path+') === '+actual,c(receipt,'proofs/records')+'.child('+r+" + '').val() === true"]),c(receipt,'proofs/targets')+'.child('+r+" + '').child("+t+" + '').val() === true"]);
 }
 function sourceContainer(parts){
  const post='newData'+'.parent()'.repeat(parts.length),op=post+".child('sv_purchase_commercial_active').val()",receipt=post+".child('sv_purchase_exterior_receipts').child("+op+')',intent=post+".child('sv_purchase_changes').child("+op+')',sourceParts=parts[1]==='compras_resumen'?[parts[0],...parts.slice(2,4)]:parts.slice(0,3),source=sourceParts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),slot=c(receipt,'recordsByPath')+'.child('+source+").child('slot').val()";
  return and(['newData.hasChildren()',"!root.child('sv_purchase_exterior_receipts').child("+op+').exists()',...(pointerPathsValidated?[]:[v(receipt,'committed')+' === true',v(intent,'schema')+' === 4']),c(receipt,'proofs/records')+'.child('+slot+" + '').val() === true",post+'.child('+source+").child('_svReadOperation').val() === "+op]);
 }
 function projection({post,operationId,depth}){
  if(!Number.isSafeInteger(depth)||depth<1||depth>20)throw new TypeError('Missing projection fence depth');
  const op=operationId,receipt="root.child('sv_purchase_exterior_receipts').child("+op+')',intent="root.child('sv_purchase_changes').child("+op+')';
  return and(["auth != null && auth.uid === 'sv-labor-service' && auth.token.svLaborService === true",'auth.token.svPurchaseCommercialProjectionOperationId === '+op,"root.child('sv_labor_guard/mode').val() === 'server'",Fence.financialRule(depth,'false'),
   "root.child('sv_purchase_commercial_active').val() === "+op,"root.child('sv_purchase_pending').child("+op+').val() === true',"!"+post+".child('sv_purchase_commercial_active').exists()",'!'+post+".child('sv_purchase_pending').exists()",
   v(intent,'schema')+' === 4',v(intent,'kind')+" === 'exterior-close'",v(intent,'flow')+" === 'exterior-direct'",v(intent,'operationId')+' === '+op,v(receipt,'schema')+' === 1',v(receipt,'kind')+' === '+v(intent,'kind'),v(receipt,'flow')+' === '+v(intent,'flow'),v(receipt,'operationId')+' === '+op,v(receipt,'committed')+' === true',v(receipt,'actorUid')+' === '+v(intent,'actorUid'),v(receipt,'listKey')+' === '+v(intent,'listKey'),v(receipt,'inputHash')+' === '+v(intent,'inputHash'),
   ...configs.flatMap(path=>["root.child('"+path+"/ready').val() === false",post+".child('"+path+"/ready').val() === true"])
  ]);
 }
 return Object.freeze({envelope,recordProof,targetProof,sourceLeaf,sourceContainer,projection});
}
module.exports=Object.freeze({create});
