'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const Recovery=require('../cotizador/purchase-receipt-projection-recovery-v4');
const Report=require('../js/core/commercial-report-read.v1');
const Graph=require('../cotizador/sale-delete-target-index');
const stock='sisventas/inventario_operativo/P',mirror='sisventas/compras_resumen/inventario_operativo/P';
function report(f){
 const root={currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},currentRole:'admin',fbDB:{},document:{hidden:false},
  permisoModulo:p=>p==='rentabilidad',svPuedeLeerDominio:d=>d==='ventas',fbRef:(_,p)=>p,
  fbQuery:(p,_,start,end,n)=>({p,start,end,n}),fbOrderByKey:()=>null,fbStartAt:x=>x,fbEndAt:x=>x,fbLimitToFirst:x=>x,
  fbGet:async q=>({val:()=>typeof q==='string'?f.get(q):Object.fromEntries(Object.entries(f.get(q.p)||{})
    .filter(([k])=>k>=q.start&&k<=q.end).sort().slice(0,q.n))})};
 return Report.create(root).load({page:'rentabilidad',from:'2026-11-01',to:'2026-11-30'});
}
async function start(t,options={}){
 const f=await create({cleanStock:true,failProjection:true,...options});
 t.after(()=>f.close());
 const done=f.receive().then(value=>({value}),error=>({error}));
 await Promise.race([f.reached,done.then(out=>{throw out.error||Error('Unexpected early end');})]);
 return {f,done};
}
for(const loss of ['none','business','projection'])test('clean receipt resumes projection only: '+loss,{timeout:10000},async t=>{
 const {f,done}=await start(t,{loseBusinessAck:loss==='business',loseProjectionAck:loss==='projection'});
 const id=f.operationId,raw=f.get('sisventas');
 a.equal(f.get(stock).general,11);a.equal(f.get(stock).stockFlowRevision,4);a.equal(f.get(stock).enCompra,0);
 a.equal(f.get(mirror).general,11);a.equal(f.get(mirror).stockFlowRevision,4);
 a.equal(f.get('sv_purchase_pending/'+id),true);
 await a.rejects(report(f),/resúmenes comerciales/);
 await a.rejects(f.project());
 const recovery=Recovery.create({...f.runtime,enabled:true});
 let queried=false;
 await a.rejects(recovery.consistent(()=>{queried=true;}),{code:'SV_PURCHASE_PROJECTION_PENDING'});
 a.equal(queried,false);
 await a.rejects(Recovery.create(f.runtime).recover());
 a.equal(f.get('sv_purchase_commercial_active'),id);
 const writes=f.sdkWrites.length;
 a.deepEqual(await recovery.recover(),{status:'projected',operationId:id});
 const result=await done;if(result.error)throw result.error;
 a.equal(result.value.operationId,id);
 a.equal((await Recovery.create({...f.runtime,enabled:true}).recover()).status,'idle');
 a.equal(f.sdkWrites.length,writes);a.equal(writes,2);
 a.deepEqual(f.get('sisventas'),raw);
 a.equal(f.get('sv_purchase_pending'),null);
 a.equal(f.get('sv_purchase_commercial_active'),null);
 a.equal(f.get('sv_purchase_approval_sources/'+id),null);
 const view=await recovery.consistent(()=>report(f));
 a.equal(view.sales.length,1);a.equal(view.sales[0].total,100);
 a.equal(view.sales[0].items[0].costoUnitarioCompra,20);
 a.equal(f.get('sisventas/comisiones/untouched/monto'),7);
 for(const path of ['sisventas/ventas/s','sisventas/ordenes/o'])Graph.validateRecord(path,f.get(path),f.get(Graph.recordPath(path)));
 a.equal(f.serverWrites.filter(w=>w.actor.token.svPurchaseCommercialProjectionOperationId===id).length,1);
});
test('read begun before receipt cannot release stale data even when projection has finished',async t=>{
 const f=await create({cleanStock:true});
 t.after(()=>f.close());
 const recovery=Recovery.create({...f.runtime,enabled:true});
 let closed=false;
 await a.rejects(recovery.consistent(async()=>{
  const prior=await report(f);
  a.equal(prior.sales[0].items[0].costoUnitarioCompra,12);
  const task=f.receive();await Promise.race([f.reached,task]);
  await f.project();await task;closed=true;return prior;
 }),{code:'SV_PURCHASE_PROJECTION_PENDING'});
 a.equal(closed,true);
 a.equal((await report(f)).sales[0].items[0].costoUnitarioCompra,20);
});
test('divergent receipt, ambiguous pending or missing actor do not invoke projector',async t=>{
 const {f,done}=await start(t);
 await a.rejects(f.project());
 const original=f.state(),before=f.serverWrites.length;
 for(const [path,change] of [
  ['sv_purchase_pending',v=>({...v,other:true})],
  ['sv_purchase_receipts/'+f.operationId,v=>({...v,actorUid:'else'})],
  ['sv_purchase_requests/'+f.operationId,v=>({...v,actorUid:null})],
  ['sv_purchase_approvals/'+f.operationId,v=>({...v,purpose:'purchase-delete'})],
  ['sv_purchase_head',()=>null],
  ['sv_client_accounts_config',v=>({...v,ready:true})]
 ]){
  const store={read:async p=>p===path?change(f.get(p)):f.get(p)};
  await a.rejects(Recovery.create({guard:f.runtime.guard,store,enabled:true}).recover(),{code:'SV_PURCHASE_PROJECTION_PENDING'});
 }
 a.equal(f.serverWrites.length,before);a.deepEqual(f.state(),original);
 await Recovery.create({...f.runtime,enabled:true}).recover();
 const result=await done;if(result.error)throw result.error;
});
test('account and sale readers cannot use prior summaries while projection is pending',async t=>{
 const {f,done}=await start(t);
 const context={uid:'u',auth:{},role:'admin',db:{},permissionRevision:1,canReadAccounts:true,canReadPayments:true};
 const capture=()=>context,read=async p=>f.get(p);
 const accounts=require('../js/core/client-account-reader.v1').create({capture,read});
 const pages=require('../js/core/commercial-pages-reader.v1').create({capture,sdk:{ref:(_,p)=>p,get:async p=>({val:()=>f.get(p)})}});
 await a.rejects(accounts.totals());
 await a.rejects(pages.detail('sales','s'));
 await a.rejects(f.project());
 await a.rejects(accounts.totals());
 await a.rejects(pages.detail('sales','s'));
 await Recovery.create({...f.runtime,enabled:true}).recover();
 const result=await done;if(result.error)throw result.error;
 a.ok(await accounts.totals());
 a.ok(await pages.detail('sales','s'));
});
