'use strict';
// Offline extension of the verified joint-create contract. Never deploys Rules.
const M=require('../../js/core/operational-read-model'),Fence=require('../../cotizador/labor-fence-policy');
const allowed=Object.freeze(['nombreLista','simuladorParaguay','comprobantesCompra','actualizadoEn','actualizadoPor']);
function build(input){
 const out=structuredClone(input),r=out.rules,row=r?.sisventas?.listas_materiales?.$record,sum=r?.sisventas?.compras_resumen?.listas_materiales?.$record,changes=r?.sv_purchase_changes?.$op;
 if(!row||!sum||changes?.kind?.['.validate']!=="newData.val() === 'joint-create'"||!r.sv_purchase_pending||!r.sv_purchase_head)throw Error('Se requiere el contrato de agrupación revisado, sin extensiones previas.');
 const rootAt=n=>'newData'+'.parent()'.repeat(n),op=post=>post+".child('sisventas/listas_materiales').child($record).child('"+M.operation+"').val()",intent=post=>post+".child('sv_purchase_changes').child("+op(post)+')';
 const access='('+row['.read']+") && auth.token.svLaborService !== true && root.child('sv_chat_roles').child(auth.uid).child('rol').val() === 'admin' && root.child('sv_permisos/admin/indiceModulos/balancecompra').val() === true && root.child('sv_sale_delete_relations/config/schema').val() === 2 && root.child('sv_sale_delete_relations/config/writerSchema').val() === 1 && ("+Fence.permissionsIdle+') && ('+require('./sdk-admission-pause-rules.cjs').open+')';
 function gate(post){const i=intent(post),current="root.child('sisventas/listas_materiales').child($record)",next=post+".child('sisventas/listas_materiales').child($record)",before='('+current+".child('"+M.revision+"').exists() ? "+current+".child('"+M.revision+"').val() : 0)";
  return '('+access+') && '+current+'.exists() && '+next+'.exists() && '+next+".child('purchaseProjectionOperationId').val() === "+op(post)+' && '+['purchaseProjectionOperationId','purchaseOperationId'].map(field=>'(!'+current+".child('"+field+"').exists() || !root.child('sv_purchase_pending').child("+current+".child('"+field+"').val()).exists())").join(' && ')+' && '+i+".child('kind').val() === 'list-edit' && "+i+".child('actorUid').val() === auth.uid && "+i+".child('jointKey').val() === $record && "+i+".child('operationId').val() === "+op(post)+' && '+post+".child('sv_purchase_head').val() === "+op(post)+' && '+post+".child('sv_purchase_pending').child("+op(post)+').val() === true && '+post+".child('sv_sale_delete_relations/config/ready').val() === false && "+i+".child('records').child($record).child('beforeRevision').val() === "+before+' && '+next+".child('"+M.revision+"').val() === "+before+' + 1 && '+i+".child('records').child($record).child('afterRevision').val() === "+next+".child('"+M.revision+"').val() && ("+current+".child('estado').val() === 'preparacion' || "+current+".child('estado').val() === 'borrador') && "+['compraConfirmacion','compraConjuntaId','desagrupada','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo'].map(f=>'!'+current+".child('"+f+"').exists()").join(' && ')+' && '+next+".child('simuladorParaguay/exteriorAppliedAt').val() === "+current+".child('simuladorParaguay/exteriorAppliedAt').val()";
 }
 // Only these leaves receive authority: no parent grant, no immutable-field deletion.
 for(const field of allowed.concat(M.revision,M.operation,'purchaseProjectionOperationId')){
  const node=row[field]??={},check=gate(rootAt(4));
  const shape=field==='nombreLista'?'newData.isString() && newData.val().length <= 160':field==='simuladorParaguay'?"newData.hasChildren(['version','parameters','complete']) && newData.child('version').val() === 6 && newData.child('parameters').hasChildren() && newData.child('complete').isBoolean()":field==='comprobantesCompra'?'newData.hasChildren()':field==='actualizadoEn'?"(newData.isString() && newData.val().length <= 64) || (newData.isNumber() && newData.val() >= 0)":field==='actualizadoPor'?'newData.isString() && newData.val().length <= 200':null;
  node['.write']='('+(node['.write']??'false')+') || ('+check+(shape?' && ('+shape+')':'')+')';
  if(node['.validate'])node['.validate']='('+node['.validate']+') || ('+check+')';
  if(shape)node['.validate']='('+(node['.validate']??'true')+') && (!('+check+') || ('+shape+'))';
  if(field==='purchaseProjectionOperationId')node['.validate']="(data.exists() && data.isString() && data.val().length >= 8 && data.val().length <= 160 && data.val().matches(/^[A-Za-z0-9_-]+$/) && newData.val() === data.val()) || (("+check+') && newData.val() === '+op(rootAt(4))+')';
  row[field]=node;
 }
 row['.validate']='('+(row['.validate']??'true')+") && (!data.child('purchaseProjectionOperationId').exists() || (newData.child('purchaseProjectionOperationId').isString() && newData.child('purchaseProjectionOperationId').val().length >= 8 && newData.child('purchaseProjectionOperationId').val().length <= 160 && newData.child('purchaseProjectionOperationId').val().matches(/^[A-Za-z0-9_-]+$/)))";
 // Every other immediate field, including unknown fields, keeps the existing authority.
 sum['.write']='('+sum['.write']+') || ('+gate(rootAt(4))+')';
 const kind="newData.child('kind').val() === 'list-edit'",post=rootAt(2),record=post+".child('sisventas/listas_materiales').child(newData.child('jointKey').val())";
 changes['.validate']='('+changes['.validate']+') && (!('+kind+') || ('+record+".exists() && "+record+".child('"+M.operation+"').val() === $op))";
 changes.kind['.validate']="newData.val() === 'joint-create' || newData.val() === 'list-edit'";
 changes.jointKey['.validate']='('+changes.jointKey['.validate']+") || (newData.isString() && newData.parent().child('kind').val() === 'list-edit')";
 const entry=changes.records.$record,entryPost=rootAt(4),entryIntent="newData.parent().parent()",source=entryPost+".child('sisventas/listas_materiales').child($record)";
 const edit=entryIntent+".child('kind').val() === 'list-edit' && $record === "+entryIntent+".child('jointKey').val() && !newData.child('sourceIndex').exists() && newData.child('beforeRevision').isNumber() && newData.child('beforeRevision').val() >= 0 && newData.child('afterRevision').val() === newData.child('beforeRevision').val() + 1 && "+source+".child('"+M.operation+"').val() === $op";
 entry['.validate']='('+entry['.validate']+') || ('+edit+')';
 return out;
}
module.exports={build,allowed};
