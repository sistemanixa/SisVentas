'use strict';
// Offline candidate. Creates an empty preparation, never products or stock.
const Edit=require('./purchase-list-edit-direct-rules.cjs'),M=require('../../js/core/operational-read-model'),Fence=require('../../cotizador/labor-fence-policy');
function build(input){
 const out=Edit.build(input),r=out.rules,row=r.sisventas.listas_materiales.$record,summary=r.sisventas.compras_resumen.listas_materiales.$record,change=r.sv_purchase_changes.$op;
 const rootAt=n=>'newData'+'.parent()'.repeat(n);
 const operation=post=>post+".child('sisventas/listas_materiales').child($record).child('"+M.operation+"').val()";
 const intent=post=>post+".child('sv_purchase_changes').child("+operation(post)+')';
 const source=post=>post+".child('sisventas/listas_materiales').child($record)";
 const mode=post=>"auth != null && auth.token.svLaborService !== true && "+intent(post)+".child('kind').val() === 'stock-create' && "+intent(post)+".child('actorUid').val() === auth.uid && "+intent(post)+".child('jointKey').val() === $record";
 const access='('+row['.read']+") && root.child('sv_chat_roles').child(auth.uid).child('rol').val() === 'admin' && root.child('sv_permisos/admin/indiceModulos/balancecompra').val() === true && ("+Fence.permissionsIdle+') && ('+require('./sdk-admission-pause-rules.cjs').open+") && root.child('sv_sale_delete_relations/config/schema').val() === 2 && root.child('sv_sale_delete_relations/config/writerSchema').val() === 1";
 function gate(post){const i=intent(post),next=source(post),op=operation(post);return '('+mode(post)+') && ('+access+") && !root.child('sisventas/listas_materiales').child($record).exists() && "+op+".length <= 120 && $record === 'ST_' + "+op+' && '+i+".child('schema').val() === 1 && "+i+".child('operationId').val() === "+op+' && '+i+".child('records').child($record).child('beforeRevision').val() === 0 && "+i+".child('records').child($record).child('afterRevision').val() === 1 && "+next+".child('"+M.revision+"').val() === 1 && "+next+".child('purchaseOperationId').val() === "+op+' && '+next+".child('purchaseProjectionOperationId').val() === "+op+' && '+post+".child('sv_purchase_head').val() === "+op+' && '+post+".child('sv_purchase_pending').child("+op+').val() === true && '+post+".child('sv_sale_delete_relations/config/ready').val() === false && "+next+".child('origen').val() === 'stock_paraguay' && "+next+".child('cliente').val() === 'Stock general' && "+next+".child('estado').val() === 'preparacion' && "+next+".child('numero').isString() && "+next+".child('numero').val().matches(/^ST-[0-9]{8}$/) && "+next+".child('fecha').isString() && "+next+".child('fecha').val().matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) && "+next+".child('ts').isNumber() && "+next+".child('ts').val() > 0 && "+next+".child('ts').val() <= now + 300000 && "+next+".child('usuario').isString() && "+next+".child('usuario').val().length <= 200 && !"+next+".child('items').exists() && !"+next+".child('ordenesIds').exists()";}
 row['.write']='('+row['.write']+') || ('+gate(rootAt(3))+')';
 row['.validate']='('+(row['.validate']||'true')+') && (!('+mode(rootAt(3))+') || ('+gate(rootAt(3))+'))';
 const allowed=new Set(['numero','origen','cliente','estado','fecha','ts','usuario',M.revision,M.operation,'purchaseOperationId','purchaseProjectionOperationId']);
 for(const [field,node]of Object.entries(row)){
  if(field.startsWith('.'))continue;
  if(!allowed.has(field)){node['.validate']='('+(node['.validate']??'true')+') && !('+mode(rootAt(4))+')';continue;}
  if(['purchaseOperationId','purchaseProjectionOperationId'].includes(field))node['.validate']='('+node['.validate']+') || (('+gate(rootAt(4))+') && newData.isString() && newData.val() === '+operation(rootAt(4))+')';
 }
 summary['.write']='('+summary['.write']+') || ('+gate(rootAt(4))+')';
 change.kind['.validate']="newData.val() === 'joint-create' || newData.val() === 'list-edit' || newData.val() === 'stock-create'";
 change.operationId['.validate']='('+change.operationId['.validate']+") && (newData.parent().child('kind').val() === 'joint-create' || newData.val().length <= 120)";
 return out;
}
module.exports={build};
