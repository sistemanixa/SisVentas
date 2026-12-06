'use strict';
// Rejects a later old-issuer S3 receipt into a terminal S4 sale. Other typed
// operations, corrections and reversals retain their existing authorities.
function allow({approval,record}){
 const path=record+".child('path').val()",sale='root.child('+path+')',list="root.child('sisventas/listas_materiales').child("+sale+".child('listaMaterialesId').val())";
 return '!('+approval+".child('purpose').val() === 'purchase-receipt' && "+path+'.matches(/^sisventas\\/ventas\\/[-A-Za-z0-9_]{1,160}$/) && '+sale+".child('compraEstado').val() === 'cerrada' && "+list+".child('exteriorCloseOperationId').exists())";
}
function protect(input){
 const out=structuredClone(input),node=out?.rules?.sv_purchase_receipts?.$op?.proofs?.records?.$slot;
 if(!node||typeof node['.validate']!=='string')throw new Error('Expected reviewed S3 record proofs');
 const approval="root.child('sv_purchase_approvals').child($op)",record=approval+".child('records').child($slot)";
 node['.validate']='('+node['.validate']+') && ('+allow({approval,record})+')';return out;
}
module.exports=Object.freeze({allow,protect});
