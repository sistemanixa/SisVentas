'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const common=['general','stockFlowRevision','_svReadRevision','_svReadOperation'];
const history=['tipo','cantidadAnterior','cantidadContada','diferencia','motivo','usuarioUid','usuario','fecha'];
const origin="root.child('sisventas/inventario_operativo').child($a)";
const mirror="root.child('sisventas/compras_resumen/inventario_operativo').child($a)";
const product="root.child('sisventas/productos').child($a)";
const v=(x,k)=>x+".child('"+k+"').val()";
const entry=x=>x+".child('ajustesConteo').child("+v(x,'_svReadOperation')+")";
const and=xs=>'('+xs.join('&&')+')';
const auth=read=>and(["auth!=null","auth.token.svLaborService!==true","("+read+")",
 "root.child('sv_chat_roles').child(auth.uid).child('rol').val()==='admin'",
 "root.child('sv_permisos/admin/indiceVersion').val()===2",
 "root.child('sv_permisos/admin/indiceModulos/ordenes').val()===true",
 "root.child('sv_permisos/admin/indiceModulos/productos').val()===true",
 "root.child('sisventas/config/stockFlow/ready').val()===true",
 "root.child('sisventas/config/stockFlow/schema').val()===1",
 "root.child('sisventas/config/stockFlow/cutId').isString()",
 product+'.exists()',product+".child('service').val()!==true"]);
function recount(initial=false){
 const x='newData',h=entry(x),qty=v(x,'general'),old=initial?'0':v('data','general');
 const delta=v(h,'diferencia'),unit=product+".child('unidad')";
 const scaled='('+qty+'*100)',floor='('+scaled+'-'+scaled+'%1)';
 const prior=initial?[
  '!data.exists()','!'+mirror+'.exists()',qty+'>0',delta+'==='+qty,
  v(x,'stockFlowRevision')+'===1',v(x,'_svReadRevision')+'===1',
  v(product,'esManoDeObra')+'!==true',
  ...['tipo','categoria'].map(k=>"(!"+product+".child('"+k+"').exists()||("+product+".child('"+k+"').isString()&&!"+v(product,k)+".matches(/.*(servicio|mano de obra).*/i)))"),
  ...['enCompra','codigo','descripcion','unidad','costoReferenciaStock','stockTransition'].map(k=>"!newData.child('"+k+"').exists()")
 ]:['data.exists()',...common.map(k=>v('data',k)+'==='+v(mirror,k)),"data.child('general').isNumber()"];
 return and([...prior,qty+'!=='+old,qty+'<=1000000000',
  '('+qty+'==='+floor+'/100||'+qty+'===('+floor+'+1)/100)',
  unit+'.isString()',unit+".val()!==''","(!"+unit+".val().matches(/^(unidad|unidades|u|un|ud|uds)$/i)||"+qty+'%1===0)',
  "newData.child('_svReadOperation').isString()",v(x,'_svReadOperation')+".matches(/^[a-zA-Z0-9_-]{1,100}$/)",
  "!data.child('ajustesConteo').child("+v(x,'_svReadOperation')+").exists()",
  h+'.hasChildren('+JSON.stringify(history)+')',v(h,'tipo')+"==='conteo_oficina'",
  v(h,'cantidadAnterior')+'==='+old,v(h,'cantidadContada')+'==='+qty,
  h+".child('diferencia').isNumber()",delta+'!==0','('+delta+'-('+qty+'-'+old+'))<0.0000005','('+delta+'-('+qty+'-'+old+'))> -0.0000005',
  v(h,'usuarioUid')+'===auth.uid',h+".child('usuario').isString()",v(h,'usuario')+'.length<=160',
  h+".child('motivo').isString()",v(h,'motivo')+'.length>=5',v(h,'motivo')+'.length<=500',
  v(h,'fecha')+'==='+v(x,'actualizadoEn'),"newData.child('actualizadoEn').isNumber()",v(x,'actualizadoEn')+'>0',v(x,'actualizadoEn')+'%1===0',
  ...['otKey','group','operationId'].map(k=>v(x,'stockTransition/'+k)+'==='+v('data','stockTransition/'+k))
 ]);
}
function build(file){
 const {predicate}=require('./v4-stock-revision-rules.cjs');
 require('../v4-recount-native.cjs').verifyFile(file);
 const tree=JSON.parse(fs.readFileSync(file)),s=tree.rules.sisventas;
 const a=s.inventario_operativo.$a,b=s.compras_resumen.inventario_operativo.$a;
 const permit=auth(a['.read']),suffix='&&('+predicate(0,'$a')+')';
 assert.ok(a['.validate'].endsWith(suffix));
 assert.ok(b['.validate'].endsWith('&&('+predicate(1,'$a')+')'));
 const old=a['.validate'].slice(0,-suffix.length);
 const fresh="newData.child('_svReadOperation').isString()&&newData.child('_svReadOperation').val().matches(/^[a-zA-Z0-9_-]{1,100}$/)&&"+entry('newData')+".exists()&&!data.child('ajustesConteo').child(newData.child('_svReadOperation').val()).exists()";
 a['.validate']='(('+fresh+')?('+permit+'&&'+recount()+'):'+old+')'+suffix;
 const grant=(node,x,more=[])=>{
  const test=and(['newData.exists()',permit,x+".child('_svReadOperation').isString()",
   v(x,'_svReadOperation')+".matches(/^[a-zA-Z0-9_-]{1,100}$/)",
   '!'+origin+".child('ajustesConteo').child("+v(x,'_svReadOperation')+").exists()",
   v(entry(x),'usuarioUid')+'===auth.uid',...more]);
  node['.write']=node['.write']?'('+test+'||('+node['.write']+'))':test;
 };
 assert.equal(a.actualizadoEn,undefined);
 a.actualizadoEn={};
 for(const k of [...common,'actualizadoEn'])grant(a[k],'newData.parent()');
 for(const k of common)grant(b[k],"newData.parent().parent().parent().parent().child('inventario_operativo').child($a)");
 assert.deepEqual(Object.keys(a.ajustesConteo),['.indexOn']);
 const record=a.ajustesConteo.$count={};
 grant(record,'newData.parent().parent()',['!data.exists()',"$count===newData.parent().parent().child('_svReadOperation').val()"]);
 for(const k of history)record[k]={'.validate':'!newData.hasChildren()'};
 record.$other={'.validate':false};
 const bytes=Buffer.byteLength(JSON.stringify(tree));
 assert.ok(bytes<=10*1024*1024);
 return {tree,bytes};
}
function initialCandidate(file){
 const raw=fs.readFileSync(file);
 assert.equal(createHash('sha256').update(raw).digest('hex'),'616571e982d158968f1f79914db217de45766986dbcb75114292281054a1b658');
 const tree=JSON.parse(raw),node=tree.rules.sisventas.inventario_operativo.$a;
 const original=node['.validate'],known=recount();
 assert.equal(original.split(known).length,2);
 node['.validate']=original.replace(known,()=>'(data.exists()?'+known+':'+recount(true)+')');
 const bytes=Buffer.byteLength(JSON.stringify(tree));
 assert.ok(bytes<10*1024*1024);
 return {tree,bytes};
}
module.exports={build,common,history,initialCandidate};
if(require.main===module){
 const {tree,bytes}=(process.argv[4]==='--initial'?initialCandidate:build)(process.argv[2]);
 fs.writeFileSync(process.argv[3],JSON.stringify(tree),{flag:'wx'});
 console.log({bytes});
}
