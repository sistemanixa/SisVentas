'use strict';
// Before S3 grants: reject the old order's first write, not only its stock delta.
const closed=v=>v===undefined||v===false||v==='false';
const gate="(root.child('sv_purchase_protocol/config/approvalSchema').val() !== 2 || (auth != null && auth.token.svLaborService === true && auth.uid === 'sv-labor-service'))";
function protectLegacy(input){
 const out=structuredClone(input),r=out.rules;
 for(const parts of [[],['sisventas'],['sisventas','ordenes'],['sisventas','compras_resumen'],['sisventas','compras_resumen','ordenes']]){
  const node=parts.reduce((v,k)=>v?.[k],r);if(!node||!closed(node['.write']))throw Error('Ancestro de órdenes concede escritura: '+parts.join('/'));
 }
 for(const base of [['sisventas','ordenes'],['sisventas','compras_resumen','ordenes']]){
  const node=base.reduce((v,k)=>v[k],r);
  function walk(current){
   if(!closed(current['.write']))current['.write']='('+current['.write']+') && '+gate;
   for(const [key,child]of Object.entries(current))if(!key.startsWith('.')&&child&&typeof child==='object')walk(child);
  }
  walk(node);
 }
 return out;
}
module.exports=Object.freeze({gate,protectLegacy});
