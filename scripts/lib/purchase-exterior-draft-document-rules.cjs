'use strict';
// Standalone draft + durable operation metadata. No original/index/business grant.
const Closed=require('./purchase-closed-shape-fields.cjs');
const and=xs=>'('+xs.join(' && ')+')',at=n=>'newData'+'.parent()'.repeat(n),closed=v=>v===undefined||v===false||v==='false';
const key=n=>and([n+'.isString()',n+'.val().matches(/^[-A-Za-z0-9_]{1,160}$/)',...['__proto__','constructor','prototype'].map(k=>n+'.val() !== '+JSON.stringify(k))]);
const documentShape=Object.freeze({type:'object',required:['id','name','size','mime','data','analyzedAt'],fields:{id:{type:'pattern-string',pattern:'^[a-f0-9]{64}$'},name:{type:'string',max:4096},size:{type:'integer',minimum:1,maximum:2097152},mime:{type:'enum',values:['application/pdf','image/jpeg','image/png','image/webp']},data:{type:'string',max:2796268},analyzedAt:{type:'integer',minimum:0},type:{type:'enum',values:['cotizacion','factura_compra']}}});
function shapeRule(s){
 if(s.type==='object'){
  const node={'.validate':s.required?.length?"newData.hasChildren("+JSON.stringify(s.required)+")":'newData.hasChildren()',$unknown:{'.validate':false}};
  for(const [name,child]of Object.entries(s.fields))node[name]=shapeRule(child);return node;
 }
 if(s.type==='array'){const item=shapeRule(s.items||s.item);item['.validate']="$index.matches(/^(0|[1-9][0-9]{0,3})$/) && ("+item['.validate']+')';return{'.validate':'newData.hasChildren()',$index:item};}
 if(s.type==='union'&&s.options.some(x=>x.type==='object'||x.type==='array')){
  const trees=s.options.filter(x=>x.type==='object'||x.type==='array');if(trees.length!==1||s.options.some(x=>!['object','array','null'].includes(x.type)))throw Error('Unión estructural desconocida');return shapeRule(trees[0]);
 }
 return{'.validate':Closed.scalarType(s.type==='string'&&s.max===undefined?{...s,max:4096}:s)};
}
function gate({identity,post,listKey}){
 const source="root.child('sisventas/listas_materiales').child("+listKey+')',before="root.child('sv_purchase_exterior_drafts').child("+listKey+')',after=post+".child('sv_purchase_exterior_drafts').child("+listKey+')',op=after+".child('operationId').val()",result=post+".child('sv_purchase_exterior_draft_ops').child("+op+')',revision='('+before+".child('revision').exists() ? "+before+".child('revision').val() : 0)",sourceRev='('+source+".child('_svReadRevision').exists() ? "+source+".child('_svReadRevision').val() : 0)";
 const cfgRevision="root.child('sv_permisos/admin/indiceRevision')";
 const authority=[identity,cfgRevision+'.isNumber()',cfgRevision+'.val() >= 0',cfgRevision+'.val() <= 9007199254740991',cfgRevision+'.val() % 1 === 0'];
 return and([...authority,"auth != null && auth.token.svLaborService !== true","root.child('sv_purchase_protocol/config/exteriorDirectSchema').val() === 1","root.child('sv_purchase_protocol/config/ready').val() === true",source+'.exists()',after+'.exists()',"!root.child('sv_purchase_exterior_draft_ops').child("+op+').exists()',"(!"+before+".exists() || "+before+".child('status').val() === 'draft')",after+".child('schema').val() === 1",after+".child('flow').val() === 'exterior-direct'",after+".child('actorUid').val() === auth.uid",after+".child('updatedAt').val() === now",after+".child('revision').val() === "+revision+' + 1',after+".child('sourceReadRevision').val() === "+sourceRev,result+".child('schema').val() === 1",result+".child('flow').val() === 'exterior-direct'",result+".child('operationId').val() === "+op,result+".child('actorUid').val() === auth.uid",result+".child('listKey').val() === "+listKey,result+".child('inputHash').isString()",result+".child('inputHash').val().matches(/^[a-f0-9]{64}$/)",result+".child('beforeRevision').val() === "+revision,result+".child('afterRevision').val() === "+revision+' + 1',result+".child('sourceReadRevision').val() === "+sourceRev,result+".child('at').val() === now",'('+after+".child('status').val() === 'draft' && "+after+".child('simulator').exists() && "+result+".child('kind').val() === 'exterior-draft-save' || "+after+".child('status').val() === 'discarded' && "+result+".child('kind').val() === 'exterior-draft-discard')",'('+source+".child('estado').val() === 'preparacion' || "+source+".child('estado').val() === 'borrador')",...['splitBase','splitManifest','compraConjuntaId','desagrupada','compraConfirmacion','aplicacionExteriorId','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo','ordenesIds','exteriorCloseOperationId','recepcionPendiente','cancelacionPendiente'].map(f=>'!'+source+".child('"+f+"').exists()"),'(!'+source+".child('stockExistenteReservado').exists() || "+source+".child('stockExistenteReservado').val() === false)",'!'+source+".child('simuladorParaguay/exteriorAppliedAt').exists()",'!'+source+".child('simuladorParaguay/exteriorAppliedBy').exists()"]);
}
function build(input,{identity,simulatorShape,documentSchema=documentShape}){
 const out=structuredClone(input),r=out.rules;if(!r||!closed(r['.write'])||!closed(r['.read'])||r.sv_purchase_exterior_drafts||r.sv_purchase_exterior_draft_ops)throw Error('Base de borradores no revisada');
 const sourceRead=r.sisventas?.listas_materiales?.$record?.['.read'];
 if(typeof sourceRead!=='string'||/\b(data|newData)\b|\$[A-Za-z_]/.test(sourceRead))throw Error('El lector de listas necesita adaptación explícita');
 if(typeof identity!=='string'||!identity.trim()||!simulatorShape)throw Error('Falta identidad/DTO cerrado');
 const metadata={schema:{type:'enum',values:[1]},flow:{type:'enum',values:['exterior-direct']},status:{type:'enum',values:['draft','discarded','committed']},revision:{type:'integer',minimum:1},operationId:{type:'key',max:160},actorUid:{type:'key',max:160},updatedAt:{type:'integer',minimum:0},sourceReadRevision:{type:'integer',minimum:0}};
 const doc=shapeRule({type:'object',fields:{...metadata,simulator:simulatorShape},required:Object.keys(metadata)}),docGate=gate({identity,post:at(2),listKey:'$listKey'});
 doc['.read']=and(['auth != null',sourceRead,"root.child('sisventas/listas_materiales').child($listKey).exists()",'$listKey.matches(/^[-A-Za-z0-9_]{1,160}$/)',...['__proto__','constructor','prototype'].map(k=>'$listKey !== '+JSON.stringify(k))]);
 // Existing discard gets only metadata leaf writes, preserving its snapshot.
 doc['.write']='('+docGate+') && !data.exists()';
 for(const name of Object.keys(metadata))doc[name]['.write']=gate({identity,post:at(3),listKey:'$listKey'});
 doc.simulator['.write']='('+gate({identity,post:at(3),listKey:'$listKey'})+") && newData.parent().child('status').val() === 'draft'";
 doc.simulator.exteriorAppliedAt={'.validate':false};doc.simulator.exteriorAppliedBy={'.validate':false};
 const attachment=shapeRule(documentSchema),fileParent='newData.parent()',size=fileParent+".child('size').val()",mime=fileParent+".child('mime').val()",prefix="("+mime+" === 'application/pdf' ? 28 : ("+mime+" === 'image/png' ? 22 : 23))";
 attachment['.validate']='('+attachment['.validate']+") && $documentId.matches(/^[a-f0-9]{64}$/) && newData.child('id').val() === $documentId";
 attachment['.write']='!data.exists() && newData.exists() && ('+gate({identity,post:at(4),listKey:'$listKey'})+") && newData.parent().parent().child('status').val() === 'draft'";
 attachment.name['.validate']='('+attachment.name['.validate']+") && newData.val().matches(/^[\\s\\S]*[.]([pP][dD][fF]|[jJ][pP][eE]?[gG]|[pP][nN][gG]|[wW][eE][bB][pP])$/)";
 attachment.data['.validate']=and([attachment.data['.validate'],"newData.val().beginsWith('data:' + "+mime+" + ';base64,')",'newData.val().length === '+prefix+' + (('+size+' + 2 - (('+size+' + 2) % 3)) / 3) * 4',"("+size+" % 3 === 0 ? newData.val().matches(/^data:[A-Za-z/]+;base64,[A-Za-z0-9+/]+$/) : ("+size+" % 3 === 1 ? newData.val().matches(/^data:[A-Za-z/]+;base64,[A-Za-z0-9+/]+==$/) : newData.val().matches(/^data:[A-Za-z/]+;base64,[A-Za-z0-9+/]+=$/)))"]);
 attachment.data['.validate']=attachment.data['.validate'].replaceAll('[A-Za-z/]','[A-Za-z\\/]').replaceAll('[A-Za-z0-9+/]','[A-Za-z0-9+\\/]');
 doc.documents={'.validate':'newData.hasChildren()',$documentId:attachment};
 r.sv_purchase_exterior_drafts={'.read':false,'.write':false,$listKey:doc};
 const fields={schema:{type:'enum',values:[1]},flow:{type:'enum',values:['exterior-direct']},kind:{type:'enum',values:['exterior-draft-save','exterior-draft-discard']},operationId:{type:'key',max:160},actorUid:{type:'key',max:160},listKey:{type:'key',max:160},inputHash:{type:'pattern-string',pattern:'^[a-f0-9]{64}$'},beforeRevision:{type:'integer',minimum:0},afterRevision:{type:'integer',minimum:1},sourceReadRevision:{type:'integer',minimum:0},at:{type:'integer',minimum:0}},result=shapeRule({type:'object',fields,required:Object.keys(fields)});
 result['.read']='auth != null && ((auth.token.svLaborService === true && auth.uid === "sv-labor-service") || (('+sourceRead+') && (!data.exists() || data.child("actorUid").val() === auth.uid)))';
 result['.write']=and(['!data.exists()','newData.exists()',key("newData.child('listKey')"),"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","newData.child('operationId').val() === $op",at(2)+".child('sv_purchase_exterior_drafts').child(newData.child('listKey').val()).child('operationId').val() === $op",gate({identity,post:at(2),listKey:"newData.child('listKey').val()"})]);
 r.sv_purchase_exterior_draft_ops={'.read':false,'.write':false,$op:result};
 r.sv_purchase_protocol.config.exteriorDirectSchema??={'.validate':'newData.val() === 1'};
 return out;
}
module.exports=Object.freeze({build,gate,shapeRule,documentShape});
