'use strict';
// Apply before approved S3 grants. This only narrows old inventory writers.
const closed=v=>v===undefined||v===false||v==='false';
function invariant(path,post){
 const before="root.child("+path+").child('enCompra')",after=post+".child("+path+").child('enCompra')";
 const zero=node=>'(!'+node+'.exists() || ('+node+'.isNumber() && '+node+'.val() === 0))';
 const same='('+before+'.isNumber() && '+after+'.isNumber() && '+before+'.val() === '+after+'.val())';
 return "(root.child('sv_purchase_protocol/config/approvalSchema').val() !== 2 || (auth != null && auth.token.svLaborService === true && auth.uid === 'sv-labor-service') || "+same+' || ('+zero(before)+' && '+zero(after)+'))';
}
function protectLegacy(input){
 const out=structuredClone(input),r=out.rules;
 for(const parts of [[],['sisventas'],['sisventas','inventario_operativo'],['sisventas','compras_resumen'],['sisventas','compras_resumen','inventario_operativo']]){
  const n=parts.reduce((v,k)=>v?.[k],r);if(!n||!closed(n['.write']))throw Error('Ancestro de inventario concede escritura: '+parts.join('/'));
 }
 for(const base of [['sisventas','inventario_operativo'],['sisventas','compras_resumen','inventario_operativo']]){
  const parent=base.reduce((v,k)=>v[k],r),bindings=Object.keys(parent).filter(k=>k.startsWith('$'));
  if(bindings.length!==1)throw Error('Registro de inventario no acotado');
  const binding=bindings[0],parts=[...base,binding],p=parts.map(k=>k.startsWith('$')?k:JSON.stringify(k)).join(" + '/' + ");
  function visit(node,depth){
   if(!closed(node['.write']))node['.write']='('+node['.write']+') && '+invariant(p,'newData'+'.parent()'.repeat(depth));
   for(const [name,child]of Object.entries(node))if(!name.startsWith('.')&&child&&typeof child==='object')visit(child,depth+1);
  }
  visit(parent[binding],parts.length);
 }
 return out;
}
module.exports=Object.freeze({invariant,protectLegacy});
