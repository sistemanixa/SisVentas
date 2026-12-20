'use strict';
// Private test port only. No environment selector, HTTP route or SDK writer.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const F=require('../../cotizador/sale-financial-dependencies-model');
const G=require('../../cotizador/labor-guard');
const Cut=require('../../cotizador/purchase-coordinated-cut-v4');
const P=require('../../cotizador/purchase-commercial-projections');
const {overlay}=require('../../cotizador/client-history-projections');
const Wire=require('../../cotizador/commercial-models/purchase-approved-wire.v1');
const check=ok=>{if(!ok)throw Object.assign(Error('Revisá la orden y la sesión de prueba.'),{code:'OC_REVIEW',statusCode:409});};
const valid=k=>typeof k==='string'&&/^[-a-zA-Z0-9_]{1,128}$/.test(k)&&!['constructor','prototype','__proto__'].includes(k);
async function run({file,current,command,beforeCommit,recoverOnly=false}){
 const actor=structuredClone(current()),stamp=Date.now();
 const {uid,role,permissionRevision,svAccessVersion:accessVersion,sessionId}=actor;
 const {operationId,kind,input}=structuredClone(command);
 check(valid(uid)&&valid(operationId)&&operationId.length>=8&&actor.cutId==='fixture-cut'&&sessionId==='demo-pagos123'&&accessVersion===1);
 check(['manual-order','edit-order','order-status'].includes(kind)&&Object.keys(command).every(k=>['kind','input','operationId'].includes(k)));
 const create=kind==='manual-order';
 const fields=kind==='order-status'?['orderKey','expectedHash','status']:['providerKey','date','items','expectedHash',create?'number':'orderKey'];
 check(input&&Object.keys(input).every(k=>fields.includes(k)));
 if(kind==='order-status')check(['enviada','cancelada'].includes(input.status));
 const key=create?require('../../cotizador/purchase-manual-order-plan').newKey(operationId):input.orderKey;
 check(valid(key));
 const path='sisventas/ordenes/'+key;
 const request={schema:1,operationId,kind,input,role,permissionRevision,actorUid:uid,accessVersion,paymentHistorySession:sessionId};
 const binding=G.digest(['synthetic-A',actor.cutId,request]);
 const store=Store.open(file,'synthetic-A'),view=store.snapshot(),sql=new DatabaseSync(file,{readOnly:true});
 const old=new Map(),receipt='sv_purchase_receipts/'+operationId;
 function root(p){
  const a=G.parts(p);
  return a[0]==='sisventas'?a.slice(0,a[1]==='compras_resumen'?4:3).join('/'):p;
 }
 function read(p){
  const r=root(p);
  if(!old.has(r))old.set(r,view.read(r));
  return G.child(old.get(r),p===r?[]:p.slice(r.length+1).split('/'));
 }
 // The second check runs while BEGIN IMMEDIATE prevents any peer write.
 const occupied=sql.prepare("SELECT 1 FROM oc_data WHERE path GLOB 'sisventas/ordenes/*/numero' AND value=? LIMIT 1");
 const free=()=>!occupied.get(JSON.stringify(input.number));
 function atomic(fn){
  return store.atomic(tx=>{
   check(same(current(),actor));
   for(const [p,value] of old)check(same(tx.read(p),value));
   return fn(tx);
  });
 }
 try{
  const authority=await require('../../cotizador/purchase-commercial-authority').readAuthority({read,request});
  Cut.requireCut(read,sessionId);
  const cut=read('sisventas/config/stockFlow');
  check(cut?.ready===true&&cut.cutId===actor.cutId&&read('sv_labor_guard')===null);
  const prior=view.one(operationId);
  if(prior){
   check(prior.binding===binding&&prior.proof===G.digest(read(receipt))&&read(receipt)?.committed===true);
   return atomic(tx=>{check(same(tx.one(operationId),prior));return prior;});
  }
  check(recoverOnly===false);
  Cut.requireFreeId(read,operationId);
  if(!create){
   const order=read(path);
   check(order?.origen==='manual'&&['borrador','enviada'].includes(order.estado));
   check(order.ventaFbKey==null&&order.listaMaterialesId==null&&!order.anulada&&
    !order.recepcionPendiente&&!order.cancelacionPendiente&&!order.generacionPendiente);
   check(order.recepciones==null||Array.isArray(order.recepciones)&&!order.recepciones.length);
   check(Array.isArray(order.items)&&order.items.length&&order.items.every(i=>i?.cantidadRecibida===0));
  }
  const query=(p,field,n)=>{
   check(create&&p==='sisventas/ordenes'&&field==='numero'&&n===input.number&&free());
   return {};
  };
  const plan=await require('../../cotizador/purchase-business-planner').plan({request,read,query,actor:uid,stamp,stockMode:'clean-v1'});
  check(plan.records.some(r=>r.path===path)&&plan.records.every(r=>r.path===path||r.path.startsWith('sisventas/inventario_operativo/')));
  const {approval,privateSource}=await require('../../cotizador/purchase-approval-materializer').prepare({...plan,operationId,actorUid:uid,authority,read,stamp,approvalSchema:2,paymentHistorySession:sessionId});
  for(const c of Object.values(approval.preconditions))check(same(read(c.path),c.present?c.value:null));
  const wire=Wire.buildPatch(approval);
  wire['sv_purchase_changes/'+operationId].at=stamp;
  const stage={...wire,['sv_purchase_approvals/'+operationId]:approval,['sv_purchase_approval_sources/'+operationId]:privateSource};
  const projected=await P.prepare({operationId,read:p=>F.normalizeRtdb(overlay(p,read(p),stage))});
  check(!projected.alreadyProcessed&&wire[receipt]?.committed===true);
  const writes=new Map();
  for(const [p,v] of Object.entries({...wire,...projected.patch})){
   if(p.startsWith('sv_purchase_approval_sources/')||p.startsWith('sv_purchase_pending/')||p==='sv_purchase_commercial_active')continue;
   check(!/^sisventas\/(ventas|pagos|comisiones)\//.test(p));
   const r=root(p);
   if(v===null&&read(p)===null)continue;
   if(!writes.has(r))writes.set(r,read(r));
   writes.set(r,overlay(r,writes.get(r),{[p]:v}));
  }
  const ack={operationId,orderKey:key,binding,proof:G.digest(F.normalizeRtdb(wire[receipt])),kind,committed:true};
  await beforeCommit?.();
  return atomic(tx=>{
   check(!tx.one(operationId)&&Date.now()<approval.expiresAt&&(!create||free()));
   for(const [p,v] of writes)tx.write(p,F.normalizeRtdb(v));
   tx.insert(ack);
   return ack;
  });
 }finally{sql.close();view.close();store.close();}
}
module.exports={run};
