'use strict';
const Financial=require('./sale-financial-dependencies-model');
const Graph=require('./sale-delete-target-index');
const same=require('node:util').isDeepStrictEqual;
const fail=()=>Object.assign(Error('La compra cerrada requiere verificar sus índices.'),{code:'SV_EXTERIOR_PROJECTION_REVIEW',statusCode:409});
const scalar=v=>typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);
const names=path=>{if(typeof path!=='string'||!path.length)throw fail();const parts=path.split('/');if(parts.some(p=>!p||/[.#$\[\]\x00-\x1f\x7f]/.test(p)||['__proto__','constructor','prototype'].includes(p)))throw fail();return parts;};
function valueAt(root,path){let node=root;for(const part of names(path)){if(node===null||typeof node!=='object'||!Object.hasOwn(node,part))return null;node=node[part];}return node??null;}
function restore(root,path,value){const parts=names(path);let node=root;for(const part of parts.slice(0,-1)){if(node[part]==null)node[part]={};if(typeof node[part]!=='object')throw fail();node=node[part];}if(value===null)delete node[parts.at(-1)];else node[parts.at(-1)]=value;}
// Inverse values are checked by Rules at commit. Protected OLD Graph independently
// authenticates the reconstructed business source before any private projection.
function reconstruct({operationId,record,current,graph}){
 if(!record||!/^sisventas\/(ventas|listas_materiales|ordenes|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||typeof record.beforePresent!=='boolean'||!Number.isSafeInteger(record.beforeRevision)||record.beforeRevision<0||record.afterRevision!==record.beforeRevision+1||!current||current._svReadOperation!==operationId||current._svPurchaseOperation!==operationId||current._svReadRevision!==record.afterRevision||!Array.isArray(record.targets)||!record.targets.length||record.targets.length-1!==record.lastTargetSlot)throw fail();
 const before=structuredClone(current),seen=new Set();
 for(const [slot,target]of record.targets.entries()){
  if(target.targetSlot!==slot||typeof target.summary!=='boolean'||typeof target.present!=='boolean'||typeof target.oldPresent!=='boolean'||target.present&&!scalar(target.value)||!target.present&&Object.hasOwn(target,'value')||target.oldPresent&&!scalar(target.oldValue)||!target.oldPresent&&Object.hasOwn(target,'oldValue'))throw fail();
  names(target.path);if(target.summary)continue;
  if(seen.has(target.path)||[...seen].some(p=>p.startsWith(target.path+'/')||target.path.startsWith(p+'/')))throw fail();seen.add(target.path);
  if(!same(valueAt(current,target.path),target.present?target.value:null))throw fail();
  restore(before,target.path,target.oldPresent?target.oldValue:null);
 }
 if(!record.beforePresent&&Financial.normalizeRtdb(before)!==null)throw fail();
 const previous=record.beforePresent?before:null;
 if((previous?._svReadRevision??0)!==record.beforeRevision)throw fail();
 if(record.path.startsWith('sisventas/inventario_operativo/')){if(record.graphKey!=null)throw fail();}
 else{
  if(record.graphKey!==Graph.recordPath(record.path).split('/').at(-1)||!same(graph,Graph.image(record.path,previous)))throw fail();
  if(record.beforePresent&&Financial.sourceDigest(previous)!==record.beforeSourceHash)throw fail();
 }
 return previous;
}
module.exports=Object.freeze({reconstruct});
