'use strict';
// Narrows legacy writers and produces a receipt-record predicate. No new grant.
const and=parts=>'('+parts.join(' && ')+')',or=parts=>'('+parts.join(' || ')+')';
const lists="root.child('sisventas/listas_materiales')";
const validKey=node=>and([node+'.isString()',node+'.val().matches(/^[-A-Za-z0-9_]{1,120}$/)',...['__proto__','constructor','prototype'].map(k=>node+'.val() !== '+JSON.stringify(k))]);
function mutableParent(path){
 const source='root.child('+path+')',manifest=source+".child('splitManifest')",checks=[manifest+".child('schema').val() === 1",source+".child('sources').hasChildren(['0','1'])",'!'+source+".child('sources/20').exists()"];
 const released=base=>'(!'+base+'.exists() || ('+base+".child('schema').val() === 1 && "+validKey(base+".child('jointKey')")+" && 'sisventas/listas_materiales/' + "+base+".child('jointKey').val() !== "+path+'))';
 for(let index=0;index<20;index++){const row=source+".child('sources/"+index+"')",id=row+".child('listId')";checks.push('(!'+row+'.exists() || ('+validKey(id)+' && '+manifest+".child('children').child("+id+".val()).val() === '"+index+"' && "+released(lists+'.child('+id+".val()).child('splitBase')")+'))');}
 const stock=manifest+".child('stockKey')";checks.push('(!'+stock+'.exists() || ('+validKey(stock)+' && '+released(lists+'.child('+stock+".val()).child('splitBase')")+'))');
 return '(!'+manifest+'.exists() || '+and(checks)+')';
}
function protectLegacy(input,{recordException=()=> 'false'}={}){
 const out=structuredClone(input),r=out.rules;
 for(const parts of [[],['sisventas'],['sisventas','listas_materiales'],['sisventas','compras_resumen'],['sisventas','compras_resumen','listas_materiales']]){const node=parts.reduce((v,k)=>v?.[k],r),grant=node?.['.write'];if(grant!==undefined&&grant!==false&&grant!=='false')throw Error('Un ancestro concede escritura y requiere revisión antes de proteger bases.');}
 const path="'sisventas/listas_materiales/' + $record",source='root.child('+path+')',guard=and([mutableParent(path),'!'+source+".child('splitBase').exists()","(auth == null || auth.token.svLaborService === true || !"+source+".child('splitManifest').exists())"]);
 for(const parts of [['sisventas','listas_materiales','$record'],['sisventas','compras_resumen','listas_materiales','$record']]){
  const node=parts.reduce((value,key)=>value?.[key],r);if(!node)throw Error('Falta el registro revisado de listas.');
  const own=parts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + ");
  function visit(current,depth){for(const [name,value]of Object.entries(current)){
   if(name==='.write'&&value!==false&&value!=='false'){
    const post='newData'+'.parent()'.repeat(depth),descendant=and(['!'+source+".child('splitBase').exists()","(auth == null || auth.token.svLaborService === true || !"+source+".child('splitManifest').exists())",'(!'+source+".child('splitManifest').exists() || "+post+'.child('+own+').exists())']);
    current[name]='('+value+') && '+(depth===parts.length?guard:descendant);
   }else if(!name.startsWith('.')&&value&&typeof value==='object')visit(value,depth+1);
  }}
  visit(node,parts.length);
  // A surviving record validates every descendant change. Complete deletion
  // still requires its parent write gate; leaf grants require their own row
  // to survive while OLD has a manifest, including a summary's own row.
  node['.validate']='('+(node['.validate']??'true')+') && ('+guard+' || ('+recordException(parts)+'))';
 }
 return out;
}
function recordPolicy({path,post,operationId}){
 const before='root.child('+path+')',base=before+".child('splitBase')",after=post+'.child('+path+')',request="root.child('sv_purchase_requests').child("+operationId+')',input=request+".child('input')",parent=lists+'.child('+base+".child('jointKey').val())",manifest=parent+".child('splitManifest')";
 const linkage=or([and([base+".child('kind').val() === 'sale'",base+".child('sourceIndex').isString()",base+".child('sourceIndex').val().matches(/^(0|[1-9]|1[0-9])$/)",manifest+".child('children').child("+input+".child('listKey').val()).val() === "+base+".child('sourceIndex').val()",parent+".child('sources').child("+base+".child('sourceIndex').val()).child('listId').val() === "+input+".child('listKey').val()"]),and([base+".child('kind').val() === 'stock'",'!'+base+".child('sourceIndex').exists()",manifest+".child('stockKey').val() === "+input+".child('listKey').val()"])]);
 const materialize=and([request+".child('schema').val() === 1",request+".child('operationId').val() === "+operationId,request+".child('actorUid').val() === auth.uid",request+".child('kind').val() === 'materialize-split'",path+" === 'sisventas/listas_materiales/' + "+input+".child('listKey').val()",base+".child('schema').val() === 1",validKey(base+".child('jointKey')"),base+".child('operationId').val() === "+input+".child('sourceOperation').val()",base+".child('revision').val() === "+input+".child('sourceRevision').val()",manifest+".child('schema').val() === 1",manifest+".child('operationId').val() === "+base+".child('operationId').val()",manifest+".child('revision').val() === "+base+".child('revision').val()",parent+".child('_svReadRevision').val() === "+base+".child('revision').val()",parent+".child('_svReadOperation').val() === "+base+".child('operationId').val()",linkage,after+'.exists()','!'+after+".child('splitBase').exists()",after+".child('_svReadOperation').val() === "+operationId,after+".child('simuladorParaguay/materializedSplitBaseId').val() === "+base+".child('operationId').val()",after+".child('simuladorParaguay/materializedSplitBaseRevision').val() === "+base+".child('revision').val()"]);
 return '(!'+path+'.matches(/^sisventas\\/listas_materiales\\/[-A-Za-z0-9_]{1,160}$/) || '+and([mutableParent(path),'(!'+base+'.exists() || '+materialize+')'])+')';
}
module.exports=Object.freeze({protectLegacy,recordPolicy,mutableParent});
