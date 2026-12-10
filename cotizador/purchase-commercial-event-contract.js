'use strict';
const Policy=require('./commercial-models/purchase-action-policy.v1');
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,160}$/.test(v);
const fail=()=>{throw Error('Evento de compra no válido.');};
function plain(value){return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function bounded(value,depth=0){if(depth>20)fail();if(value&&typeof value==='object'){if(Object.keys(value).length>512)fail();for(const [name,child]of Object.entries(value)){if(['__proto__','prototype','constructor'].includes(name))fail();bounded(child,depth+1);}}else if(!['string','number','boolean'].includes(typeof value)&&value!==null||typeof value==='number'&&!Number.isFinite(value))fail();}
function validateRequest(value,id){
 if(!plain(value)||value.schema!==1||!key(id)||value.operationId!==id||typeof value.actorUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(value.actorUid)||(!Policy.roles.includes(value.role)||value.role!=='admin'&&value.kind!=='resolve'&&!Policy.action(value.kind,value.input))||!Number.isSafeInteger(value.permissionRevision)||value.permissionRevision<0||!['receipt','order-delete','order-status','order-cancel-received','order-reconcile','manual-order','edit-order','confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','prepare-sale','gather-sources','joint-split','materialize-split','recover-journal','resolve'].includes(value.kind)||!plain(value.input)||Object.keys(value).some(name=>!['schema','operationId','actorUid','role','permissionRevision','accessVersion','kind','input'].includes(name)))fail();
 if(value.kind==='resolve'){if(!key(value.input.targetOperationId)||Object.keys(value.input).join(',')!=='targetOperationId')fail();}else if(typeof value.input.expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(value.input.expectedHash))fail();
 if(value.accessVersion!=null&&(!Number.isSafeInteger(value.accessVersion)||value.accessVersion<0))fail();bounded(value.input);if(value.kind==='gather-sources'){const{expectedHash,...body}=value.input;const normalized=require('./purchase-gather-plan').input(body);if(normalized.preparationKey!==null&&expectedHash!==normalized.expectedPreparationHash)fail();}return value;
}
function validateIntent(value,id){
 if(value?.schema===4)return require('./purchase-exterior-close-event-contract').validateIntent(value,id);
 if(!plain(value)||![2,3].includes(value.schema)||value.kind!=='commercial-commit'||!key(id)||value.operationId!==id||typeof value.actorUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(value.actorUid)||!Number.isSafeInteger(value.at)||value.at<=0||!value.records||typeof value.records!=='object'||Object.keys(value).sort().join(',')!=='actorUid,at,kind,operationId,records,schema')fail();
 const keys=Object.keys(value.records);if(!keys.length||keys.length>(value.schema===3?64:21)||keys.some((key,index)=>key!==String(index)))fail();
 for(const record of Object.values(value.records))if(!plain(record)||!['graph','operational'].includes(record.kind)||typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||typeof record.beforePresent!=='boolean')fail();
 bounded(value.records);return value;
}
module.exports=Object.freeze({validateRequest,validateIntent});
