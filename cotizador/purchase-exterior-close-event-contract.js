'use strict';
const fail=()=>{throw Error('Evento de cierre de compra no válido.');};
const safe=v=>Number.isSafeInteger(v)&&v>=0;
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
function validateIntent(v,id){
 const header=['schema','flow','kind','operationId','actorUid','listKey','inputHash','permissionRevision','accessVersion','at','draft','records','lastRecordSlot','recordsByPath','targetsByPath'];
 if(!plain(v)||v.schema!==4||v.flow!=='exterior-direct'||v.kind!=='exterior-close'||!key(id)||id.length<8||v.operationId!==id||!key(v.actorUid)||!key(v.listKey)||!/^[a-f0-9]{64}$/.test(v.inputHash)||!safe(v.permissionRevision)||v.accessVersion!=null&&!safe(v.accessVersion)||!safe(v.at)||v.at===0||Object.keys(v).some(k=>!header.includes(k))||!plain(v.draft)||!safe(v.draft.beforeRevision)||v.draft.afterRevision!==v.draft.beforeRevision+1||!Array.isArray(v.records)||!v.records.length||v.records.length>64||v.lastRecordSlot!==v.records.length-1||!plain(v.recordsByPath)||!plain(v.targetsByPath))fail();
 let targets=0,nodes=0;
 for(const [slot,r]of v.records.entries()){
  if(!plain(r)||r.slot!==slot||!/^sisventas\/(ventas|listas_materiales|ordenes|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(r.path)||!Array.isArray(r.targets)||!r.targets.length||r.lastTargetSlot!==r.targets.length-1||typeof r.beforePresent!=='boolean'||!safe(r.beforeRevision)||r.afterRevision!==r.beforeRevision+1)fail();
  for(const [index,t]of r.targets.entries())if(!plain(t)||t.targetSlot!==index||typeof t.path!=='string'||!t.path||typeof t.summary!=='boolean'||typeof t.present!=='boolean'||typeof t.oldPresent!=='boolean')fail();
  targets+=r.targets.length;if(targets>4096)fail();
 }
 function bound(value,depth=0){if(++nodes>120000||depth>20)fail();if(value&&typeof value==='object'){if(Object.keys(value).length>4096)fail();for(const [name,child]of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(name))fail();bound(child,depth+1);}}else if(value!==null&&!['string','number','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value))fail();}
 bound(v);return v;
}
module.exports=Object.freeze({validateIntent});
