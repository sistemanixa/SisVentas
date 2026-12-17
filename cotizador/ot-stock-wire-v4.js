'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const {digest,parts}=require('./labor-guard');
const Policy=require('./ot-lifecycle-policy');
const fail=()=>Object.assign(Error('La OT cambió antes de confirmar el stock.'),{statusCode:409,code:'SV_OT_STOCK_CONFLICT'});
// Called only after all protocol checks on the complete patch. No cached planning image.
function compact({patch,actor,lease,before}){
 const cap=Policy.token(actor,lease),kind=cap.svOTLifecycleKind;
 if(cap.svOTLifecycleVersion!==1||!['delivery','custody','return'].includes(kind))return patch;
 const path='sisventas/ordenes_trabajo/'+cap.svOTLifecycleOTKey;
 const next=patch[path];
 if(!next||!actor.input?.expectedOTHash)return patch;
 if(digest(before)!==actor.input.expectedOTHash||before.ventaFbKey!==cap.svOTLifecycleSaleKey||
    next.ventaFbKey!==before.ventaFbKey||actor.input.otKey!==cap.svOTLifecycleOTKey||actor.input.kind!==kind)throw fail();
 if(Object.keys(patch).some(p=>p.startsWith(path+'/')))throw fail();
 const wire={...patch};
 delete wire[path];
 let count=0;
 for(const key of new Set([...Object.keys(before),...Object.keys(next)])){
  if(Object.hasOwn(next,key)&&Object.hasOwn(before,key)&&same(before[key],next[key]))continue;
  if(parts(key).length!==1||['__proto__','constructor','prototype'].includes(key))throw fail();
  wire[path+'/'+key]=Object.hasOwn(next,key)?next[key]:null;
  count++;
 }
 if(!count||Buffer.byteLength(JSON.stringify(wire))>=Buffer.byteLength(JSON.stringify(patch)))return patch;
 return wire;
}
module.exports={compact};
