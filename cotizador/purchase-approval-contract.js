'use strict';
const Graph=require('./sale-delete-target-index'),Manifest=require('./purchase-scalar-manifest');
const Policy=require('./commercial-models/purchase-action-policy.v1');
const purposes=Object.freeze({crearManual:['purchase-order'],editarOrden:['purchase-order'],marcarEnviada:['purchase-order'],registrarRecepcion:['purchase-receipt'],conciliarCostos:['purchase-costs'],cancelarBorrador:['purchase-order'],eliminarBorrador:['purchase-delete'],anularRecepcion:['purchase-delete'],recuperarOperacion:['purchase-order','purchase-receipt']});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=()=>Object.assign(Error('La aprobación de compra no es válida.'),{code:'SV_PURCHASE_APPROVAL_CONTRACT',statusCode:409});
function lookup(rows,entry){const tree={};rows.forEach((row,index)=>{let node=tree;const parts=row.path.split('/');for(const part of parts.slice(0,-1))node=node[part]||(node[part]={});node[parts.at(-1)]=entry(row,String(index));});return tree;}
const chain=rows=>rows.map((row,index)=>({...structuredClone(row),...(index?{previousSlot:String(index-1)}:{})}));
function create({operationId,actorUid,authority,purpose='purchase-costs',targets,records,preconditions=[],stamp,ttl=60000,schema=1,paymentHistorySession}){
 if(!key(operationId)||!key(actorUid)||!Policy.roles.includes(authority?.role)||!Number.isSafeInteger(authority.permissionRevision)||authority.permissionRevision<0||!(authority.accessVersion===null||Number.isSafeInteger(authority.accessVersion)&&authority.accessVersion>=0)||!Number.isSafeInteger(stamp)||stamp<=0||!Number.isSafeInteger(ttl)||ttl<1||ttl>60000||!Number.isSafeInteger(stamp+ttl))throw fail();
 if(![1,2].includes(schema))throw fail();
 const limit=schema===2?4096:512;
 Manifest.targets(targets,false,limit);
 if(!['purchase-costs','purchase-receipt','purchase-order','purchase-delete','purchase-sale-link'].includes(purpose))throw fail();
 if(preconditions.length)Manifest.conditions(preconditions,limit);
 if(!Array.isArray(records)||!records.length||records.length>(schema===2?64:21))throw fail();
 const action=authority.purchaseAction;
 if(action!=null){if(schema!==2||!Object.hasOwn(purposes,action)||!purposes[action].includes(purpose)||!Policy.moduleAllowed(authority.role,authority.permissions)||!Policy.value({role:authority.role,permissions:authority.permissions,action}))throw fail();}
 else if(authority.role!=='admin'&&authority.role!=='administrativo')throw fail();
 if(action==='crearManual'||action==null&&authority.role==='administrativo'){
  if(schema!==2||purpose!=='purchase-order'||records.filter(r=>r.path.startsWith('sisventas/ordenes/')&&r.beforePresent===false).length!==1||records.some(r=>!r.path.startsWith('sisventas/inventario_operativo/')&&!(r.path.startsWith('sisventas/ordenes/')&&r.beforePresent===false)))throw fail();
 }
 const seen=new Set();
 for(const record of records){
  if(typeof record.path!=='string'||!/^sisventas\/(ventas|ordenes|listas_materiales|inventario_operativo)\/[-A-Za-z0-9_]{1,160}$/.test(record.path)||seen.has(record.path)||!key(record.path.split('/').at(-1))||typeof record.beforePresent!=='boolean'||record.beforePresent&&!hash(record.beforeSourceHash)||!record.beforePresent&&record.beforeSourceHash!==null||!(record.afterSourceHash===null||hash(record.afterSourceHash)))throw fail();
  seen.add(record.path);
  if(record.path.startsWith('sisventas/inventario_operativo/')){
   if(record.kind!=='operational'||record.graphKey!==null||!Number.isSafeInteger(record.beforeRevision)||record.beforeRevision<0||record.afterRevision!==record.beforeRevision+1)throw fail();
  }else if(record.kind!=='graph'||record.graphKey!==Graph.recordPath(record.path).split('/').at(-1)||Object.hasOwn(record,'beforeRevision')||Object.hasOwn(record,'afterRevision'))throw fail();
 }
 for(const target of targets){
  const source=target.path.startsWith('sisventas/compras_resumen/')?target.path.replace('sisventas/compras_resumen/','sisventas/'):target.path;
  if(!records.some(record=>source.startsWith(record.path+'/')))throw fail();
 }
 // Every live original binds all its leaves to this one operation.
 for(const record of records)if(record.afterSourceHash!==null&&!targets.some(target=>target.path===record.path+'/_svPurchaseOperation'&&target.present&&target.value===operationId))throw fail();
 for(const record of records)if(record.kind==='operational'){
  for(const target of targets.filter(target=>target.path.startsWith(record.path+'/')))if(!preconditions.some(condition=>condition.path===target.path))throw fail();
  for(const field of ['general','reservado','enCompra','_svReadRevision'])if(!preconditions.some(condition=>condition.path===record.path+'/'+field))throw fail();
 }
 // Derive these targets only after validating every business leaf. The caller
 // cannot propose a history path. No prior flag can make invalidation unsafe.
 if(paymentHistorySession!==undefined&&(schema!==2||typeof paymentHistorySession!=='string'||!/^demo-[-A-Za-z0-9_]{8,80}$/.test(paymentHistorySession)))throw fail();
 if(paymentHistorySession&&(purpose==='purchase-sale-link'||purpose==='purchase-order')){
  const history=require('./sale-payment-history-invalidation');
  const delta=history.invalidate(Object.fromEntries(targets.map(t=>[t.path,t.value])));
  targets=targets.concat(Object.keys(delta).map(path=>({path,present:true,value:false})));
  if(targets.length>limit)throw fail();
 }
 const approval={schema,operationId,actorUid,purpose,role:authority.role,permissionRevision:authority.permissionRevision,accessVersion:authority.accessVersion,createdAt:stamp,expiresAt:stamp+ttl,targets:chain(targets),lastTargetSlot:String(targets.length-1),preconditions:chain(preconditions),lastPreconditionSlot:preconditions.length?String(preconditions.length-1):null,records:schema===2?chain(records):structuredClone(records),...(schema===2?{lastRecordSlot:String(records.length-1)}:{}),targetsByPath:lookup(targets,(target,slot)=>({slot,present:target.present,...(target.present?{value:target.value}:{})})),recordsByPath:lookup(records,(_record,slot)=>({slot}))};
 if(paymentHistorySession)approval.paymentHistorySession=paymentHistorySession;
 return approval;
}
module.exports=Object.freeze({create});
