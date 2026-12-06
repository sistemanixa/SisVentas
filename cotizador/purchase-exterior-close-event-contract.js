'use strict';
const fail=()=>{throw Error('Evento de cierre de compra no válido.');};
const safe=v=>Number.isSafeInteger(v)&&v>=0;
const accessVersion=v=>safe(v)||typeof v==='string'&&/^[a-f0-9]{48}$/.test(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
function validateIntent(v,id){
 // Only the durable notification travels through Eventarc. The atomic receipt
 // holds the closed proof matrix, fetched by the projector after the commit.
 const header=['schema','flow','kind','operationId','actorUid','listKey','inputHash','permissionRevision','accessVersion','at','draft'];
 if(!plain(v)||v.schema!==4||v.flow!=='exterior-direct'||v.kind!=='exterior-close'||!key(id)||id.length<8||v.operationId!==id||!key(v.actorUid)||!key(v.listKey)||typeof v.inputHash!=='string'||!/^[a-f0-9]{64}$/.test(v.inputHash)||!safe(v.permissionRevision)||v.accessVersion!=null&&!accessVersion(v.accessVersion)||!safe(v.at)||v.at===0||Object.keys(v).some(k=>!header.includes(k))||!plain(v.draft)||Object.keys(v.draft).sort().join(',')!=='afterRevision,beforeRevision'||!safe(v.draft.beforeRevision)||!safe(v.draft.afterRevision)||v.draft.afterRevision!==v.draft.beforeRevision+1)fail();
 return v;
}
module.exports=Object.freeze({validateIntent});
