'use strict';
// Deliberate metadata read extension, not a business or private-result grant.
const installed=new WeakSet(),closed=value=>value===undefined||value===false||value==='false';
function adminRead(identity){
 if(typeof identity!=='string'||!identity.trim())throw Error('Falta la identidad administrativa revisada.');
 const intent="root.child('sv_purchase_changes').child($op)",revision="root.child('sv_permisos/admin/indiceRevision')";
 return '('+[
  '('+identity+')',revision+'.isNumber()',revision+'.val() >= 0',revision+'.val() <= 9007199254740991',revision+'.val() % 1 === 0',
  "$op.matches(/^[A-Za-z0-9_-]{8,160}$/)",...['__proto__','constructor','prototype'].map(key=>'$op !== '+JSON.stringify(key)),
  intent+'.exists()',intent+".child('operationId').val() === $op",
  '(('+intent+".child('schema').val() === 1 && ("+['joint-create','list-edit','stock-create'].map(kind=>intent+".child('kind').val() === '"+kind+"'").join(' || ')+')) || (('+intent+".child('schema').val() === 2 || "+intent+".child('schema').val() === 3) && "+intent+".child('kind').val() === 'commercial-commit'))",
  '(!data.exists() || data.val() === true)'
 ].join(' && ')+')';
}
function install(r,identity){
 const parent=r?.sv_purchase_pending,row=parent?.$op;
 if(!r||!closed(r['.read'])||!parent||!closed(parent['.read'])||!row||typeof row['.read']!=='string'||installed.has(row))throw Error('Se requiere la lectura puntual de pendientes, sin permiso ancestro.');
 row['.read']='('+row['.read']+') || '+adminRead(identity);installed.add(row);return row;
}
module.exports=Object.freeze({adminRead,install});
