'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Graph=require('../cotizador/sale-delete-target-index'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections'),F=require('../cotizador/sale-financial-dependencies-model'),Model=require('../cotizador/purchase-commercial-projections');
function put(root,path,value){const parts=path.split('/');let node=root;for(const part of parts.slice(0,-1))node=node[part]||(node[part]={});node[parts.at(-1)]=structuredClone(value);}
async function fixture(saleMode=false){
 const before=saleMode?{id:'V1',fecha:'2026-12-04',cliente:'Cliente ficticio',responsableUid:'actor',total:121,subtotal:100,iva:21,items:[{cod:'P1',qty:1,punit:100,sub:100,costoTotalCompra:10}],costoTotal:10}:{numero:'OC-fixture',estado:'borrador',items:[{codigo:'P1',cantidadOrdenada:1}]},after=saleMode?{...structuredClone(before),costoTotal:12,items:[{...before.items[0],costoTotalCompra:12}],_svPurchaseOperation:'operation1'}:{...structuredClone(before),estado:'recibida',_svPurchaseOperation:'operation1'},path=saleMode?'sisventas/ventas/sale':'sisventas/ordenes/order';
 const sales=saleMode?{sale:before}:{},state={};const sources=Object.fromEntries(Graph.roots.map(root=>[root,root===(saleMode?'sisventas/ventas':'sisventas/ordenes')?{[saleMode?'sale':'order']:before}:null]));
 const graph=await Graph.prepare(sources,{generation:'fixture-generation-1'}),pages=await Pages.prepare({sales,payments:{},owner:()=> 'actor',generation:'fixture-generation-1',nativeCollections:true}),accounts=await Accounts.prepare({sales,payments:{},customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation:'fixture-generation-1'});
 for(const built of [graph,pages,accounts])for(const [p,v]of Object.entries(built.patch))put(state,p,v);
 for(const config of ['sv_commercial_pages_config','sv_client_accounts_config'])put(state,config,{schema:1,generation:'fixture-generation-1',ready:false,nativeCollectionsReady:true,nativeCollectionsSchema:1});put(state,'sv_sale_delete_relations/config/ready',false);
 put(state,path,after);put(state,'sv_purchase_pending',{operation1:true});put(state,'sv_purchase_commercial_active','operation1');
 put(state,'sv_purchase_approvals/operation1',{schema:1,operationId:'operation1',actorUid:'actor',records:[{path,graphKey:Graph.recordPath(path).split('/').at(-1),beforePresent:true,beforeSourceHash:F.sourceDigest(before),afterSourceHash:F.sourceDigest(after)}]});
 put(state,'sv_purchase_approval_sources/operation1',{operationId:'operation1',actorUid:'actor',originals:[{path,present:true,value:before}]});
 put(state,'sv_purchase_receipts/operation1',{operationId:'operation1',actorUid:'actor',approvalId:'operation1',committed:true});
 return{state,before,after,path,read:async p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],state)??null)};
}
test('commercial event derives real Graph indexes from privileged before and verified committed after without changing originals',async()=>{
 const f=await fixture(),result=await Model.prepare({operationId:'operation1',read:f.read});
 assert.equal(result.patch[Graph.recordPath(f.path)].sourceHash,F.sourceDigest(f.after));assert.equal(Object.keys(result.patch).some(p=>p.startsWith('sisventas/')),false);assert.equal(result.patch['sv_purchase_pending/operation1'],null);assert.equal(result.patch['sv_commercial_pages_config/ready'],true);assert.deepEqual(await f.read(f.path),f.after);
});
test('changed source, wrong receipt or concurrent pending never restores readiness',async()=>{
 for(const mutate of [f=>put(f.state,f.path+'/estado','cancelada'),f=>put(f.state,'sv_purchase_receipts/operation1/actorUid','foreign'),f=>put(f.state,'sv_purchase_pending/other',true),f=>put(f.state,'sv_commercial_pages/v1/coverage/ready',false)]){const f=await fixture();mutate(f);await assert.rejects(()=>Model.prepare({operationId:'operation1',read:f.read}));}
});
test('sale cost projection uses genuine Pages and Accounts and preserves balances and original ownership',async()=>{
 const f=await fixture(true),result=await Model.prepare({operationId:'operation1',read:f.read});
 assert.equal(result.patch[Graph.recordPath(f.path)].sourceHash,F.sourceDigest(f.after));
 assert.equal(result.patch['sv_commercial_pages/v1/records/sales/sale'].ownerUid,'actor');
 const before=await f.read('sv_commercial_pages/v1/records/sales/sale'),after=result.patch['sv_commercial_pages/v1/records/sales/sale'];assert.equal(after.totalCents,before.totalCents);assert.equal(after.balanceCents,before.balanceCents);
 assert.equal(Object.keys(result.patch).some(p=>p.startsWith('sisventas/')),false);
});
test('real Guard stages only privately proven metadata, finishes after user revocation and replay does not commit again',async()=>{
 const f=await fixture(true),Projector=require('../cotizador/purchase-commercial-projector'),{createLaborGuard,put:write,child,parts}=require('../cotizador/labor-guard');
 put(f.state,'sv_labor_config',{schema:1,ready:true,writerSchema:2});put(f.state,'sv_chat_roles/actor',{activo:false,rol:'vendedor'});
 let commits=0;const store={read:f.read,exists:async path=>(await f.read(path))!==null,acquire:async lease=>{put(f.state,'sv_labor_guard',lease);},abort:async()=>{delete f.state.sv_labor_guard;},query:async()=>({}),commit:async(patch,lease,actor)=>{
  const claims=Projector.commitClaims(actor.purchaseCommercialProjectionProof,actor,lease,patch);assert.equal(claims.svPurchaseCommercialProjectionOperationId,'operation1');
  assert.equal(Object.keys(patch).some(p=>p.startsWith('sisventas/')),false);commits++;
  for(const [path,value]of Object.entries(patch)){const next=write(f.state,parts(path),value);for(const name of Object.keys(f.state))delete f.state[name];Object.assign(f.state,next);}
 }};
 const guard=createLaborGuard({store,now:()=>1000,uuid:()=> 'fence-operation-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const projector=Projector.create({guard,store,enabled:true}),before=await f.read(f.path);
 assert.equal((await projector.process('operation1')).projected,true);assert.equal(commits,1);assert.deepEqual(await f.read(f.path),before);assert.equal(await f.read('sv_purchase_approval_sources/operation1'),null);assert.equal((await projector.process('operation1')).alreadyProcessed,true);assert.equal(commits,1);
 assert.throws(()=>Projector.consume({patch:{}},{}));assert.throws(()=>Projector.commitClaims({}, {}, {}, {}));
});

async function indexed(){
 const f=await fixture(true);
 const {patch}=await F.prepare({ventas:{sale:f.before},gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'test-finance'});
 for(const [path,value] of Object.entries(patch))put(f.state,path,value);
 return f;
}
test('indexed purchase keeps exactly the canonical financial delta and fences both inputs',async()=>{
 const f=await indexed(),plan=await Model.prepare({operationId:'operation1',read:f.read});
 const expected=await require('../cotizador/sale-financial-dependencies-delta').delta({changes:[{path:f.path,before:f.before,after:f.after}],read:f.read});
 const changed={};
 for(const [path,value] of Object.entries(expected))if(F.sourceDigest(await f.read(path))!==F.sourceDigest(value))changed[path]=value;
 assert.equal(Object.keys(changed).length,3);
 assert.deepEqual(Object.fromEntries(Object.entries(plan.patch).filter(([p])=>p.startsWith(F.ROOT+'/'))),changed);
 for(const path of Object.keys(changed))assert.deepEqual(plan.snapshots.get(path),await f.read(path));
});
for(const [kind,key] of [['sale','sales/sale/sourceHash'],['record','records/'+F.digest('sisventas/ventas/sale')+'/sourceHash'],['coverage','coverage'],['revision','coverage/revision']]){
 test('rejects stale financial '+kind+' before restoring availability',async()=>{
  const f=await indexed();
  put(f.state,F.ROOT+'/'+key,kind==='coverage'?null:kind==='revision'?Number.MAX_SAFE_INTEGER:'stale');
  const original=structuredClone(f.state);
  await assert.rejects(Model.prepare({operationId:'operation1',read:f.read}),{code:'SV_PURCHASE_COMMERCIAL_PROJECTION'});
  assert.deepEqual(f.state,original);
 });
}
for(const fault of ['none','drift','offline']){
 test('projector rechecks frozen images in bounded groups and drains reads before release: '+fault,async()=>{
  const f=await indexed(),Projector=require('../cotizador/purchase-commercial-projector');
  const {createLaborGuard}=require('../cotizador/labor-guard');
  put(f.state,'sv_labor_config',{schema:1,ready:true,writerSchema:2});
  const plan=await Model.prepare({operationId:'operation1',read:f.read});
  const keys=[...plan.snapshots.keys()],reads=new Map();
  let inflight=0,peak=0,committed=0,aborted=0,pendingReads=0,started=false;
  const store={
   async read(path){
    if(path==='sv_purchase_pending'&&++pendingReads===2)started=true;
    if(!started||!plan.snapshots.has(path))return f.read(path);
    reads.set(path,(reads.get(path)||0)+1);
    peak=Math.max(peak,++inflight);
    try{
     const value=await f.read(path);
     if(path===keys[1]){
      if(fault==='offline')throw Error('offline');
      if(fault==='drift')return null;
     }
     return value;
    }finally{inflight--;}
   },
   acquire:async lease=>put(f.state,'sv_labor_guard',lease),
   exists:async p=>await f.read(p)!==null,query:async()=>({}),
   async abort(){assert.equal(inflight,0);aborted++;delete f.state.sv_labor_guard;},
   async commit(patch,lease,actor){
    assert.equal(inflight,0);
    Projector.commitClaims(actor.purchaseCommercialProjectionProof,actor,lease,patch);
    committed++;
   }
  };
  const guard=createLaborGuard({store,commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
  const result=Projector.create({guard,store,enabled:true}).process('operation1');
  if(fault==='none')await result;else await assert.rejects(result);
  assert.equal(peak,4);
  assert.equal(committed,Number(fault==='none'));
  assert.equal(aborted,Number(fault!=='none'));
  assert.deepEqual([...reads.keys()],fault==='none'?keys:keys.slice(0,4));
  assert.ok([...reads.values()].every(count=>count===1));
 });
}
