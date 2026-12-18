'use strict';
// Adaptación exclusiva de la fixture de V2. Nunca se carga en la aplicación.
const a=require('node:assert/strict'),fs=require('node:fs');
const {generate,hash,fields}=require('../../scripts/v4-coverage/client-address-demo/compose.cjs');
const input='44efec37162cdef3775f97003bb3098ef167abfae4f277100dfcf8352116809b';
const flag='auth.token.svAddressDemo===2';
function build(bytes){
 const prior=generate(bytes);
 a.equal(hash(prior),input);
 const doc=JSON.parse(prior),r=doc.rules,s=r.sisventas;
 function version(node){
  const old=node['.write'];
  a.equal(old.split('auth.token.svAddressDemo===1').length,2);
  node['.write']=old.replace('auth.token.svAddressDemo===1',flag)
 }
 for(const n of [s.ordenes_trabajo.$a,s.listados_resumen.ordenes_trabajo.$a]){
  for(const k of fields)version(n[k]);
 }
 version(r.sv_ot_fields_audit.$a.$b);
 const trial=r.sv_client_address_trial.$id,at=".child('at').val()===auth.token.svAddressAt";
 version(trial);a.equal(trial['.write'].split(at).length,4);
 trial.proofVersion={'.validate':'newData.val()===2'};
 const top='newData.parent().parent()',proof=top+".child('sv_labor_receipts').child($id)";
 const checks=["newData.child('proofVersion').val()===2",proof+".child('confirmedAt').val()===now",
  "auth.token.svClientHistoryWriterVersion===1","auth.token.svSaleFinancialWriterVersion===1",
  "root.child('sv_sale_financial_dependencies/v1').exists()",
  ...['indiceModulos/venta','indiceModulos/presupuesto','acciones/ventas/crear','acciones/presupuestos/editar'].map(p=>"root.child('sv_permisos/admin/"+p+"').val()===true")];
 for(const key of ['o','other']){
  for(const part of ['ordenes_trabajo','listados_resumen/ordenes_trabajo']){
   const prefix='sisventas/'+part+'/'+key+'/';
   for(const k of ['stockTransition','stockFlowRevision','remitosEntrega','audit']){
    for(const tree of ['root',top])checks.push('!'+tree+".child('"+prefix+k+"').exists()");
   }
   for(const tree of ['root',top])checks.push(tree+".child('"+prefix+"materiales/0/qty').val()===3");
  }
 }
 trial['.write']=trial['.write'].replaceAll(at,".child('at').val()===now")+'&&'+checks.join('&&');
 const marker=s.ordenes_trabajo.$a._svListOperation,stock=marker['.validate'];
 a.equal(stock,"(newData.val()===newData.parent().parent().parent().parent().child('sisventas/ordenes_trabajo/'+$a).child('stockTransition').child('operationId').val())");
 const tree='newData.parent().parent().parent().parent()';
 const record=tree+".child('sv_client_address_trial').child(auth.token.opId)";
 const event=tree+".child('sv_ot_fields_audit').child($a).child(auth.token.opId)";
 const branch=['auth!=null',flag,"auth.token.svLaborService===true","auth.token.mode==='commit'","auth.uid==='u'","auth.token.actorUid===auth.uid",
  "($a==='o'||$a==='other')","newData.val()===auth.token.opId",
  "!root.child('sv_client_address_trial').child(auth.token.opId).exists()",record+".child('proofVersion').val()===2",
  "!data.parent().child('stockTransition').exists()","!newData.parent().child('stockTransition').exists()",
  "!root.child('sv_ot_fields_audit').child($a).child(auth.token.opId).exists()",
  event+".child('group').val()==='direccion'",event+".child('id').val()===newData.val()",event+".child('uid').val()===auth.uid",
  event+".child('at').val()===now",event+".child('revision').val()===1",
  "newData.parent().child('_svOTFieldsOperation').val()===newData.val()",
  "newData.parent().child('_svOTFieldsRevision').val()===1",
  "newData.parent().child('_svListRevision').val()===data.parent().child('_svListRevision').val()+1"];
 marker['.validate']=stock+'||('+branch.join('&&')+')';
 const out=Buffer.from(JSON.stringify(doc));a.ok(out.length<=10485760);return out
}
module.exports={build};
if(require.main===module){
 a.equal(process.env.SV_399_DEMO,'exclusive');
 const bytes=build(fs.readFileSync(process.argv[2]));
 fs.writeFileSync(process.argv[3],bytes,{flag:'wx'});console.log(bytes.length,hash(bytes));
}
