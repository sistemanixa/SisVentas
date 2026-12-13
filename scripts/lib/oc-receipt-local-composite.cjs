'use strict';
// Offline only. Add exact receipt targets on the pinned composite. No publication.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const pin='a29201e1dec1b007be00a4e25807ef462831d71869de13c8ffbe47a087656f78';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function compose(bytes){
 assert.equal(sha(bytes),pin);
 const out=JSON.parse(bytes),r=out.rules;
 for(const family of ['targets','preconditions']){
  const proof=r.sv_purchase_receipts.$a.proofs[family].$b;
  const a="root.child('sv_purchase_approvals').child($a)",p=a+".child('"+family+"').child($b).child('path').val()";
  const prefix=p+'.matches(/^sisventas';
  const i=proof['.validate'].indexOf(prefix);assert(i>=0);
  const end=proof['.validate'].indexOf('$/)',i)+3;assert(end>i);
  const old=proof['.validate'].slice(i,end);
  const pattern="^sisventas\\/((compras_resumen\\/)?inventario_operativo\\/[-A-Za-z0-9_]{1,160}\\/stockFlowRevision|ventas\\/[-A-Za-z0-9_]{1,160}\\/(_svReadRevision|_svReadOperation))$";
  proof['.validate']=proof['.validate'].replace(old,()=> '('+old+'||('+a+".child('purpose').val()==='purchase-receipt'&&"+p+'.matches(/'+pattern+'/)))');
 }
 const fields=['general','stockFlowRevision','enCompra','_svReadRevision','_svReadOperation',...['unit','order','number','stamp','receipt','basis'].map(f=>'costoReferenciaStock/'+f)];
 for(const domain of ['inventario_operativo','compras_resumen/inventario_operativo','ventas']){
  const mirror=domain.startsWith('compras'),sale=domain==='ventas';
  const base=domain.split('/').reduce((o,k)=>o[k],r.sisventas).$a;
  for(const field of sale?['_svReadRevision','_svReadOperation']:mirror?fields:[...fields,'operaciones/$b','_svPurchaseOperation']){
   const parts=field.split('/'),node=parts.reduce((o,k)=>o[k],base);
   const post='newData'+'.parent()'.repeat(3+Number(mirror)+parts.length);
   const op=post+".child('sv_purchase_commercial_active').val()";
   const approval="root.child('sv_purchase_approvals').child("+op+")",receipt=post+".child('sv_purchase_receipts').child("+op+")";
   const source="'sisventas/"+(sale?'ventas':'inventario_operativo')+"/'+$a";
   const path=field==='operaciones/$b'?"'sisventas/inventario_operativo/'+$a+'/operaciones/'+$b":"'sisventas/"+domain+"/'+$a+'/"+field+"'";
   const lookup=approval+".child('targetsByPath').child("+path+")",slot=lookup+".child('slot').val()";
   const record=approval+".child('recordsByPath').child("+source+").child('slot').val()";
   const prior=approval+".child('preconditions').child("+slot+")";
   const gates=['auth!=null','auth.token.svLaborService!==true','newData.exists()','!newData.hasChildren()',
    approval+".child('actorUid').val()===auth.uid",approval+".child('purpose').val()==='purchase-receipt'",
    approval+".child('schema').val()===2",approval+".child('expiresAt').val()>now",
    "!root.child('sv_purchase_receipts').child("+op+").exists()",receipt+".child('committed').val()===true",
    prior+".child('path').val()==="+path,prior+".child('present').val()===data.exists()",
    "(!data.exists()||"+prior+".child('value').val()===data.val())",
    receipt+".child('proofs/preconditions').child("+slot+").val()===true",
    lookup+".child('slot').isString()",lookup+".child('present').val()===true",lookup+".child('value').val()===newData.val()",
    approval+".child('targets').child("+slot+").child('path').val()==="+path,
    receipt+".child('proofs/targets').child("+slot+").val()===true",receipt+".child('proofs/records').child("+record+").val()===true"];
   if(field==='stockFlowRevision')gates.push(require('./purchase-approved-direct-v3-rules.cjs').TYPE_RULES['inventario_operativo/stockFlowRevision']);
   if(field==='general')gates.push('data.isNumber()','newData.isNumber()','newData.val()>data.val()');
   if(field==='enCompra')gates.push('data.isNumber()','newData.isNumber()','newData.val()>=0','newData.val()<data.val()');
   if(field==='_svReadRevision')gates.push('newData.isNumber()','newData.val()===(data.exists()?data.val()+1:1)');
   if(field.endsWith('Operation')||field.endsWith('/receipt'))gates.push('newData.val()==='+op);
   if(field==='operaciones/$b')gates.push('!data.exists()','$b==='+op,'newData.isNumber()');
   node['.write']='('+(node['.write']??false)+')||('+gates.join('&&')+')';
  }
 }
 // Existing OT and recount branches are preserved verbatim. Commercial receipts
 // are restricted to already initialized, clean SKUs and matching projections.
 const stock=r.sisventas.inventario_operativo.$a;
 const post='newData.parent().parent().parent()',op="newData.child('_svPurchaseOperation').val()";
 const app="root.child('sv_purchase_approvals').child("+op+")",rec=post+".child('sv_purchase_receipts').child("+op+")";
 const source="'sisventas/inventario_operativo/'+$a";
 const slot=app+".child('recordsByPath').child("+source+").child('slot').val()";
 const oldMirror="root.child('sisventas/compras_resumen/inventario_operativo').child($a)";
 const mirror=post+".child('sisventas/compras_resumen/inventario_operativo').child($a)";
 const eq=(left,right,k)=>left+".child('"+k+"').val()==="+right+".child('"+k+"').val()";
 const checks=[
  'auth!=null','auth.token.svLaborService!==true',post+".child('sv_purchase_commercial_active').val()==="+op,
  app+".child('actorUid').val()===auth.uid",app+".child('purpose').val()==='purchase-receipt'",
  app+".child('schema').val()===2",app+".child('expiresAt').val()>now",
  app+".child('records').child("+slot+").child('path').val()==="+source,
  "!root.child('sv_purchase_receipts').child("+op+").exists()",rec+".child('committed').val()===true",
  rec+".child('proofs/records').child("+slot+").val()===true",
  "newData.child('_svReadOperation').val()==="+op,"data.child('_svReadOperation').val()!=="+op,
  "!data.child('operaciones').child("+op+").exists()","newData.child('operaciones').child("+op+").isNumber()",
  "newData.child('general').val()>data.child('general').val()",
  "newData.child('enCompra').val()>=0","newData.child('enCompra').val()<data.child('enCompra').val()",
  "newData.child('costoReferenciaStock/receipt').val()==="+op,
  ...['general','enCompra','stockFlowRevision','_svReadRevision','_svReadOperation'].flatMap(k=>[eq('data',oldMirror,k),eq('newData',mirror,k)]),
  ...['stockFlowRevision','_svReadRevision'].map(k=>"newData.child('"+k+"').val()===data.child('"+k+"').val()+1"),
  ...['reservado','consumido','asignaciones','rendicionesOT'].flatMap(k=>['data','newData'].map(side=>'!'+side+".child('"+k+"').exists()"))
 ];
 stock['.validate']='('+stock['.validate']+')||('+checks.join('&&')+')';
 return out;
}
if(require.main===module){
 const text=JSON.stringify(compose(fs.readFileSync(process.argv[2])));
 assert(Buffer.byteLength(text)<=10485760);
 fs.writeFileSync(process.argv[3],text,{flag:'wx'});console.log(Buffer.byteLength(text),sha(text));
}
module.exports={compose};
