'use strict';
// Sólo fixture de laboratorio. Sin concesiones de lectura ni escrituras de registro OT.
const fs=require('node:fs'),a=require('node:assert/strict'),hash=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const base='a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87';
const fields=['dir','direccion','direccionPersonalizada','_svListRevision','_svListOperation','_svOTFieldsBase','_svOTFieldsRevision','_svOTFieldsOperation'];
const all=items=>items.join('&&'),id='auth.token.opId',top=n=>'newData'+'.parent()'.repeat(n),v=(t,k)=>t+".child('"+k+"').val()",old=k=>v('root',k),eq=(t,k,x)=>v(t,k)+'==='+x;
function generate(bytes){
 a.equal(hash(bytes),base);
 const doc=JSON.parse(bytes),r=doc.rules,s=r.sisventas;
 a.equal(r.sv_client_address_trial,undefined);
 const record="sv_client_address_trial",receipt="sv_labor_receipts";
 const ref=(t,p)=>t+".child('"+p+"').child("+id+")";
 const token="auth!=null&&auth.uid==='u'&&auth.token.svLaborService===true&&auth.token.mode==='commit'&&auth.token.svAddressDemo===1&&auth.token.actorUid===auth.uid";
 const live=n=>all([token,"!"+ref('root',record)+".exists()",ref(top(n),record)+".exists()"]);
 const isOrder="($a==='o'||$a==='other')";
 function extra(node,rule){
  const old=node['.write'];a.ok(typeof old==='string'||old===false||old===undefined);
  node['.write']=old?'('+old+')||('+rule+')':rule
 }
 for(const [node,depth] of [[s.ordenes_trabajo.$a,4],[s.listados_resumen.ordenes_trabajo.$a,5]]){
  for(const k of fields)extra(node[k],all([isOrder,live(depth),'newData.exists()']));
 }
 extra(r.sv_ot_fields_audit.$a.$b,all([isOrder,'$b==='+id,live(3),'!data.exists()','newData.exists()']));
 const root=top(2),proof=ref(root,receipt);
 const tests=[token,'$id==='+id,'!data.exists()','newData.exists()',old('sv_labor_guard/expiresAt')+'>now',
  ...['actorUid','opId','fence','digest'].map(k=>eq('root','sv_labor_guard/'+k,'auth.token.'+k)),
  eq('root','sv_labor_guard/mode',"'user'"),'!'+root+".child('sv_labor_guard').exists()",
  '!'+ref('root',receipt)+'.exists()',eq(proof,'actorUid','auth.uid'),eq(proof,'digest','auth.token.digest'),eq(proof,'fence','auth.token.fence'),eq(proof,'result/id',id),eq(proof,'result/recordHash','auth.token.svAddressRecordHash'),
  eq('root','sv_chat_roles/u/activo',true),eq('root','sv_chat_roles/u/rol',"'admin'"),
  old('sv_access_resets/u/required')+'!==true',"(!root.child('sv_access_resets/u/version').exists()||"+eq('root','sv_access_resets/u/version','auth.token.passwordAccessVersion')+')',
  "!root.child('sv_permisos/admin/bloqueados').exists()",eq('root','sv_permisos/admin/indiceVersion',2),eq('root','sv_permisos/admin/indiceRevision',1),
  ...['indiceModulos/clientes','indiceModulos/ordentrabajo','acciones/clientes/editar','acciones/ot/editar','acciones/ot/editarDatosAdministrativos'].map(k=>eq('root','sv_permisos/admin/'+k,true)),
  ...Object.entries({id,uid:'auth.uid',permissionRevision:1,source:'auth.token.svAddressSource',at:'auth.token.svAddressAt','scope/clientKey':"'c'",'scope/group':"'g'",'scope/office':"'sede_c'",'scope/from':"'Uno'",'scope/address':"'Nueva'",'scope/orders/0':"'o'",'scope/orders/1':"'other'",'events/o':'auth.token.svAddressO','events/other':'auth.token.svAddressOther'}).map(([k,x])=>eq('newData',k,x)),
  eq('root','sisventas/clientes/c/activo',true),eq('root','sisventas/clientes/c/activoRevision',3),
  eq('root','sisventas/clientes_unificados_indice/c/clienteKey',"'g'"),eq('root','sisventas/clientes_unificados_indice/c/sedeKey',"'sede_c'"),
  eq('root','sisventas/clientes_unificados/g/sedes/sede_c/legacyFbKey',"'c'"),eq('root','sisventas/clientes_unificados/g/sedes/sede_c/activo',true),
  eq(root,'sisventas/clientes_unificados/g/actualizadoEn','auth.token.svAddressAt'),
  eq('root','sv_client_history_config/ready',true),eq('root','sv_client_history/v1/state/revision',1),eq(root,'sv_client_history/v1/state/revision',2)];
 for(const k of ['clientes/c/dir','clientes/c/direccion','clientes_unificados/g/sedes/sede_c/direccion'])tests.push(eq('root','sisventas/'+k,"'Uno'"),eq(root,'sisventas/'+k,"'Nueva'"));
 for(const key of ['o','other']){
  const audit=ref(root,'sv_ot_fields_audit/'+key);
  tests.push('!'+ref('root','sv_ot_fields_audit/'+key)+'.exists()',eq(audit,'id',id),eq(audit,'at','auth.token.svAddressAt'),eq(audit,'uid','auth.uid'),eq(audit,'group',"'direccion'"));
  const prefix='sisventas/ordenes_trabajo/'+key+'/';
  tests.push(eq('root',prefix+'clienteFbKey',"'c'"),eq('root',prefix+'estado',key==='o'?"'pendiente'":"'programada'"));
  for(const path of [prefix,'sisventas/listados_resumen/ordenes_trabajo/'+key+'/']){
   tests.push(eq('root',path+'dir',"'Uno'"),eq('root',path+'_svListRevision',7),eq('root',path+'_svListOperation',"'prev'"),"!root.child('"+path+"_svOTFieldsRevision').exists()");
   for(const [field,x]of Object.entries({dir:"'Nueva'",direccion:"'Nueva'",direccionPersonalizada:false,_svListRevision:8,_svListOperation:id,_svOTFieldsRevision:1,_svOTFieldsOperation:id,'_svOTFieldsBase/schema':1}))tests.push(eq(root,path+field,x));
  }
 }
 function schema(paths){
  const out={};for(const path of paths){let n=out;for(const k of path.split('/')){n.$other={'.validate':false};n=n[k]??={}}n['.validate']='!newData.hasChildren()'}
  return out
 }
 r[record]={$id:{'.write':all(tests),...schema(['id','uid','permissionRevision','source','at','scope/clientKey','scope/group','scope/office','scope/from','scope/address','scope/orders/0','scope/orders/1','events/o','events/other'])}};
 const out=Buffer.from(JSON.stringify(doc));a.ok(out.length<=10485760);return out
}
module.exports={generate,fields,hash};
if(require.main===module){
 const out=generate(fs.readFileSync(process.argv[2]));console.log(out.length,hash(out));fs.writeFileSync(process.argv[3],out,{flag:'wx'})
}
