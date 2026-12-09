'use strict';
// Additive request admission and read-only scalar precondition. No Draft writer.
function build(input){
 const out=structuredClone(input),row=out.rules?.sv_purchase_requests?.$op,fields=row?.input;
 if(!row||!fields||typeof row.kind?.['.validate']!=='string'||!row.kind['.validate'].includes('prepare-sale')||fields.sources||fields.preparationKey||fields.expectedPreparationHash)throw Error('Base de solicitudes de compra no revisada.');
 row.kind['.validate']='('+row.kind['.validate']+") || newData.val() === 'gather-sources'";
 const isGather="newData.parent().child('kind').val() === 'gather-sources'",childGather="newData.parent().parent().child('kind').val() === 'gather-sources'";
 for(const [name,node]of Object.entries(fields))if(!['.validate','$other','expectedHash'].includes(name)&&typeof node?.['.validate']==='string')node['.validate']='!('+childGather+') && ('+node['.validate']+')';
 fields['.validate']='('+isGather+" ? (newData.hasChildren(['expectedHash','sources']) && (newData.hasChild('preparationKey') === newData.hasChild('expectedPreparationHash'))) : ("+fields['.validate']+'))';
 fields.preparationKey={'.validate':childGather+" && newData.isString() && newData.val().matches(/^[-A-Za-z0-9_]{1,120}$/) && !newData.val().matches(/^(constructor|prototype|__proto__)$/)"};
 fields.expectedPreparationHash={'.validate':childGather+" && newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/) && newData.val() === newData.parent().child('expectedHash').val()"};
 fields.sources={'.validate':childGather+" && newData.hasChild('0')",$index:{'.validate':"$index.matches(/^(0|[1-9]|1[0-9])$/) && newData.hasChildren(['kind','key','sourceHash'])",kind:{'.validate':"newData.val() === 'sale' || newData.val() === 'budget'"},key:{'.validate':"newData.isString() && newData.val().matches(/^[-A-Za-z0-9_]{1,120}$/) && !newData.val().matches(/^(constructor|prototype|__proto__)$/)"},sourceHash:{'.validate':"newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/)"},$other:{'.validate':false}}};
 const condition=out.rules.sv_purchase_receipts?.$op?.proofs?.preconditions?.$slot;
 const path="root.child('sv_purchase_approvals').child($op).child('preconditions').child($slot).child('path').val()";
 const old=path+".matches(/^sv_purchase_exterior_draft_counters\\/[-A-Za-z0-9_]{1,160}\\/(revision|operationId)$/)";
 if(typeof condition?.['.validate']!=='string'||condition['.validate'].split(old).length!==2)throw Error('No se encontró la condición escalar revisada.');
 condition['.validate']=condition['.validate'].replace(old,'('+old+' || '+path+".matches(/^sv_purchase_exterior_drafts\\/[-A-Za-z0-9_]{1,160}\\/revision$/))");
 return out;
}
module.exports=Object.freeze({build});
