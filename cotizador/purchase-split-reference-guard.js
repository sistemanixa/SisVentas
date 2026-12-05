'use strict';
// Internal guard only. This helper grants no read/write permission and never writes.
const F=require('./sale-financial-dependencies-model');
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=()=>Object.assign(Error('Esta preparación conserva decisiones de compras separadas. Guardá primero esas preparaciones antes de modificar o eliminar su origen.'),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE',statusCode:409});
function ids(record){
 const m=record?.splitManifest;if(m===undefined)return [];
 if(!plain(m)||m.schema!==1||!key(m.operationId)||!Number.isSafeInteger(m.revision)||m.revision<2||!plain(m.children)||!Array.isArray(record.sources)||record.sources.length<2||record.sources.length>20||record.sources.some((s,i)=>!key(s?.listId)||m.children[s.listId]!==String(i))||Object.keys(m.children).length!==record.sources.length||new Set(record.sources.map(s=>s.listId)).size!==record.sources.length||m.stockKey!==undefined&&(m.stockKey!=='ST_'+m.operationId||!key(m.stockKey)))throw fail();
 return Object.keys(m.children).concat(m.stockKey?[m.stockKey]:[]);
}
async function check({recordKey,record,read}){
 if(!key(recordKey)||typeof read!=='function')throw fail();
 const refs=ids(record);let values;try{values=await Promise.all(refs.map(id=>read('sisventas/listas_materiales/'+id+'/splitBase')));}catch{throw Object.assign(Error('No se pudieron verificar las referencias de la separación.'),{code:'SV_PURCHASE_SPLIT_UNAVAILABLE',statusCode:503});}
 // A malformed pointer is never treated as evidence that a dependent disappeared.
 if(values.some(v=>v!==null&&(!plain(v)||v.schema!==1||!key(v.jointKey)||!key(v.operationId)||v.operationId.length<8||!Number.isSafeInteger(v.revision)||v.revision<2||!['sale','stock'].includes(v.kind)||Object.keys(v).sort().join(',')!==(v.kind==='sale'?'jointKey,kind,operationId,revision,schema,sourceIndex':'jointKey,kind,operationId,revision,schema')||v.kind==='sale'&&(typeof v.sourceIndex!=='string'||!/^(?:[0-9]|1[0-9])$/.test(v.sourceIndex))||v.jointKey===recordKey)))throw fail();
 return true;
}
async function protect({recordKey,scope}){
 if(!key(recordKey)||!scope||typeof scope.get!=='function'||typeof scope.beforeCommit!=='function')throw fail();
 const path='sisventas/listas_materiales/'+recordKey,record=await scope.get(path);await check({recordKey,record,read:p=>scope.get(p)});
 if(!record?.splitManifest)return;
 const original=F.digest(record);
 scope.beforeCommit(async({readFresh})=>{const fresh=await readFresh(path);if(F.digest(fresh)!==original)throw fail();await check({recordKey,record:fresh,read:readFresh});});
}
module.exports={ids,check,protect};
