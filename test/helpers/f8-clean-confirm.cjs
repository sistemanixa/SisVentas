'use strict';
const a=require('node:assert/strict');
const Business=require('../../cotizador/purchase-business-planner');
const Materializer=require('../../cotizador/purchase-approval-materializer');
const Wire=require('../../js/core/purchase-approved-wire.v1');
const Projection=require('../../cotizador/purchase-commercial-projections');
const F=require('../../cotizador/sale-financial-dependencies-model');
const Graph=require('../../cotizador/sale-delete-target-index');
const Operational=require('../../cotizador/operational-read-model');
const {get,set}=require('./purchase-order-receipt-persistence.fixture.cjs');

// Isolated RAM boundary. No issuer, Rules or implicit write on an external target.
async function fixture(tree,actor,stamp){
 const read=async p=>F.normalizeRtdb(get(tree,p));
 const query=async (path,field,v)=>Object.fromEntries(Object.entries(await read(path)||{}).filter(([,row])=>row[field]===v));
 const graph=await Graph.prepare(Object.fromEntries(await Promise.all(Graph.roots.map(async p=>[p,await read(p)]))),{generation:'f8-graph'});
 const apply=patch=>{for(const [p,v]of Object.entries(patch))set(tree,p,v);};
 apply(graph.patch);
 const writes=[];
 async function plan(kind,operationId,input,stockMode='clean-v1'){
  const request={schema:1,operationId,actorUid:actor,role:'admin',permissionRevision:1,kind,input};
  return Business.plan({request,read,query,actor,stamp,stockMode});
 }
 async function stage(kind,operationId,input){
  const proposal=await plan(kind,operationId,input);
  const {approval,privateSource}=await Materializer.prepare({operationId,actorUid:actor,authority:{role:'admin',permissionRevision:1,accessVersion:null},...proposal,read,stamp,approvalSchema:2});
  const patch=Wire.buildPatch(approval);
  patch['sv_purchase_changes/'+operationId].at=stamp;
  const snapshot=structuredClone(tree);
  function commit(){
   a.deepEqual(tree,snapshot,'La imagen RAM cambió antes del lote');
   const next=structuredClone(tree);
   set(next,'sv_purchase_approvals/'+operationId,approval);
   set(next,'sv_purchase_approval_sources/'+operationId,privateSource);
   for(const [path,value]of Object.entries(patch))set(next,path,value);
   // A scalar patch uses numeric paths. RTDB returns dense rows as arrays.
   for(const {path}of proposal.records){
    set(next,path,F.normalizeRtdb(get(next,path)));
    if(Operational.domains.includes(path.split('/')[1])){
     const summary=path.replace('sisventas/','sisventas/compras_resumen/');
     set(next,summary,F.normalizeRtdb(get(next,summary)));
    }
   }
   for(const [p,v]of Object.entries(next))tree[p]=v;
   writes.push(operationId);
  }
  return {commit,approval,proposal};
 }
 async function project(operationId){
  const result=await Projection.prepare({operationId,read});
  for(const [p,v]of result.snapshots)a.deepEqual(await read(p),v,p);
  apply(result.patch);
  return result.alreadyProcessed;
 }
 async function run(kind,id,input){
  const result=await stage(kind,id,input);
  result.commit();
  a.equal(await read('sv_purchase_pending/'+id),true);
  a.equal(await read('sv_client_accounts_config/ready'),false);
  a.equal(await project(id),false);
  a.equal(await read('sv_client_accounts_config/ready'),true);
  a.equal(await read('sv_purchase_pending/'+id),null);
  a.equal(await project(id),true);
  for(const r of result.proposal.records){
   const domain=r.path.split('/')[1];
   if(Operational.domains.includes(domain))a.deepEqual(await read(r.path.replace('sisventas/','sisventas/compras_resumen/')),F.normalizeRtdb(Operational.summary(domain,await read(r.path))));
  }
  return result;
 }
 return {read,query,plan,stage,run,writes,project};
}
module.exports={fixture};
