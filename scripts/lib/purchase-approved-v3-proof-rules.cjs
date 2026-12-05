'use strict';
// Expressions for the explicit v3 contract. Does not install grants or emit approvals.
const MAX_TARGETS=4096,MAX_RECORDS=64;
const LEAF_SLOT='(0|[1-9][0-9]{0,2}|[1-3][0-9]{3}|40[0-8][0-9]|409[0-5])';
const RECORD_SLOT='(0|[1-5]?[0-9]|6[0-3])';
const SOURCE_PATH='sisventas\\/(ventas|ordenes|listas_materiales|inventario_operativo)\\/[-A-Za-z0-9_]{1,160}';
const and=parts=>'('+parts.join(' && ')+')',equal=(a,b)=>a+'.val() === '+b+'.val()',hash=node=>node+'.isString() && '+node+'.val().matches(/^[a-f0-9]{64}$/)';
const scalar=node=>'('+node+'.isString() || '+node+'.isNumber() || '+node+'.isBoolean())';
const slot=(node,pattern)=>node+'.isString() && '+node+'.val().matches(/^'+pattern+'$/)';
function chain({approval,receipt,entry,group,slotName='$slot',pattern=LEAF_SLOT}){
 const previous=entry+".child('previousSlot')";
 return and([slotName+'.matches(/^'+pattern+'$/)',entry+'.exists()',"("+slotName+" === '0' ? !"+previous+'.exists() : ('+slot(previous,pattern)+' && '+previous+'.val() !== '+slotName+' && '+receipt+".child('proofs/"+group+"').child("+previous+'.val()).val() === true))']);
}
function endpoints({approval,receipt,group,lastField,pattern=LEAF_SLOT,optional=false}){
 const entries=approval+".child('"+group+"')",proofs=receipt+".child('proofs/"+group+"')",last=approval+".child('"+lastField+"')";
 const required=and([slot(last,pattern),entries+'.child('+last+'.val()).exists()',proofs+".child('0').val() === true",proofs+'.child('+last+'.val()).val() === true']);
 return optional?'('+entries+".child('0').exists() ? "+required+' : (!'+last+'.exists() && !'+proofs+'.exists()))':required;
}
function scalarProofParts({post,approval,receipt,group,pathRule}){
 if(!['targets','preconditions'].includes(group)||typeof pathRule!=='function')throw Error('Se requiere una política explícita de hojas v3.');
 const entry=approval+".child('"+group+"').child($slot)",path=entry+".child('path')",actual=(group==='targets'?post:'root')+'.child('+path+'.val())';
 return ['newData.val() === true',chain({approval,receipt,entry,group}),pathRule(path),entry+".child('present').isBoolean()",'('+entry+".child('present').val() === true ? ("+scalar(entry+".child('value')")+' && '+scalar(actual)+' && '+equal(actual,entry+".child('value')")+') : !'+actual+'.exists())'];
}
function scalarProof(options){return and(scalarProofParts(options));}
function recordProof({post,approval,receipt,operationId}){
 const entry=approval+".child('records').child($slot)",path=entry+".child('path')",before='root.child('+path+'.val())',after=post+'.child('+path+'.val())',image="root.child('sv_sale_delete_relations/v1/records').child("+entry+".child('graphKey').val())",lookup=approval+".child('recordsByPath').child("+path+".val()).child('slot')",afterHash=entry+".child('afterSourceHash')";
 const graph=and([entry+".child('kind').val() === 'graph'",path+'.val().matches(/^sisventas\\/(ventas|ordenes|listas_materiales)\\/[-A-Za-z0-9_]{1,160}$/)',hash(entry+".child('graphKey')"),'('+entry+".child('beforePresent').val() === true ? ("+hash(entry+".child('beforeSourceHash')")+' && '+image+".child('schema').val() === 2 && "+equal(image+".child('path')",path)+' && '+equal(image+".child('sourceHash')",entry+".child('beforeSourceHash')")+') : (!'+image+'.exists() && !'+entry+".child('beforeSourceHash').exists()))",'!'+entry+".child('beforeRevision').exists()",'!'+entry+".child('afterRevision').exists()"]);
 const operational=and([entry+".child('kind').val() === 'operational'",path+'.val().matches(/^sisventas\\/inventario_operativo\\/[-A-Za-z0-9_]{1,160}$/)','!'+entry+".child('graphKey').exists()",entry+".child('beforeRevision').isNumber()",entry+".child('beforeRevision').val() >= 0",entry+".child('beforeRevision').val() % 1 === 0",entry+".child('afterRevision').val() === "+entry+".child('beforeRevision').val() + 1",'('+before+".child('_svReadRevision').exists() ? "+equal(before+".child('_svReadRevision')",entry+".child('beforeRevision')")+' : '+entry+".child('beforeRevision').val() === 0)",'(!'+after+'.exists() || '+equal(after+".child('_svReadRevision')",entry+".child('afterRevision')")+')']);
 return and(['newData.val() === true',chain({approval,receipt,entry,group:'records',pattern:RECORD_SLOT}),path+'.isString()',path+'.val().matches(/^'+SOURCE_PATH+'$/)',lookup+".val() === $slot",entry+".child('beforePresent').isBoolean()",entry+".child('beforePresent').val() === "+before+'.exists()','('+graph+' || '+operational+')','('+afterHash+'.exists() ? ('+hash(afterHash)+' && '+after+'.exists() && '+after+".child('_svPurchaseOperation').val() === "+operationId+') : !'+after+'.exists())']);
}
module.exports=Object.freeze({MAX_TARGETS,MAX_RECORDS,LEAF_SLOT,RECORD_SLOT,chain,endpoints,scalarProof,scalarProofParts,recordProof});
