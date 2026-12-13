'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Graph=require('../cotizador/sale-delete-target-index'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections'),F=require('../cotizador/sale-financial-dependencies-model'),Wire=require('../js/core/purchase-exterior-direct-wire.v1'),Model=require('../cotizador/purchase-exterior-close-projections');
function put(root,path,value){const parts=path.split('/');let node=root;for(const part of parts.slice(0,-1))node=node[part]??={};node[parts.at(-1)]=structuredClone(value);}
async function fixture(){
 const op='exterior_operation_001',path='sisventas/ventas/S',before={id:'V-FICTICIA',fecha:'2026-12-04',cliente:'Cliente ficticio',responsableUid:'actor',total:121,subtotal:100,iva:21,items:[{cod:'P',qty:1,punit:100,sub:100,costoTotalCompra:10}],costoTotal:10,_svReadRevision:2},after=structuredClone(before);Object.assign(after,{costoTotal:12,_svReadRevision:3,_svReadOperation:op,_svPurchaseOperation:op});after.items[0].costoTotalCompra=12;
 const state={},sales={S:before},generation='exterior-fixture-1',sources=Object.fromEntries(Graph.roots.map(root=>[root,root==='sisventas/ventas'?sales:null]));
 const built=await Promise.all([Graph.prepare(sources,{generation}),Pages.prepare({sales,payments:{},owner:()=> 'actor',generation,nativeCollections:true}),Accounts.prepare({sales,payments:{},customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation})]);
 for(const output of built)for(const [key,value]of Object.entries(output.patch))put(state,key,value);
 for(const config of ['sv_commercial_pages_config','sv_client_accounts_config'])put(state,config,{schema:1,generation,ready:false,nativeCollectionsReady:true,nativeCollectionsSchema:1});put(state,'sv_sale_delete_relations/config/ready',false);
 const targets=Wire.difference(before,after),record={slot:0,path,beforePresent:true,beforeRevision:2,afterRevision:3,graphKey:Graph.recordPath(path).split('/').at(-1),beforeSourceHash:F.sourceDigest(before),targets,lastTargetSlot:targets.length-1};
 put(state,path,after);put(state,'sv_purchase_pending',{[op]:true});put(state,'sv_purchase_commercial_active',op);
 put(state,'sv_purchase_changes/'+op,{schema:4,kind:'exterior-close',flow:'exterior-direct',operationId:op,actorUid:'actor',listKey:'L',inputHash:'a'.repeat(64),permissionRevision:1,at:1000,draft:{beforeRevision:1,afterRevision:2}});
 put(state,'sv_purchase_exterior_receipts/'+op,{schema:1,kind:'exterior-close',flow:'exterior-direct',operationId:op,actorUid:'actor',listKey:'L',inputHash:'a'.repeat(64),beforeRevision:1,afterRevision:2,at:1000,records:[record],lastRecordSlot:0,committed:true,proofs:{records:{0:true}}});
 put(state,'sv_purchase_exterior_drafts/L',{status:'committed',operationId:op,actorUid:'actor',revision:2});
 const reads=[],read=async key=>{reads.push(key);return structuredClone(key.split('/').reduce((v,k)=>v?.[k],state)??null);};return{state,read,reads,op,path,before,after};
}
test('direct close projects real protected indices after commit without reading approvals or changing originals',async()=>{const f=await fixture(),result=await Model.prepare({operationId:f.op,read:f.read});assert.equal(result.patch[Graph.recordPath(f.path)].sourceHash,F.sourceDigest(f.after));const previous=await f.read('sv_commercial_pages/v1/records/sales/S'),next=result.patch['sv_commercial_pages/v1/records/sales/S'];assert.equal(next.balanceCents,previous.balanceCents);assert.equal(next.totalCents,previous.totalCents);assert.equal(next.ownerUid,'actor');assert.equal(Object.keys(result.patch).some(p=>p.startsWith('sisventas/')),false);assert.equal(f.reads.some(p=>/approval|sv_purchase_requests/.test(p)),false);assert.equal(result.patch['sv_purchase_pending/'+f.op],null);assert.deepEqual(await f.read(f.path),f.after);});
test('foreign receipt, changed source, concurrent operation or uncommitted draft never restore readiness',async()=>{for(const mutate of [f=>put(f.state,'sv_purchase_exterior_receipts/'+f.op+'/actorUid','foreign'),f=>put(f.state,f.path+'/total',999),f=>put(f.state,'sv_purchase_pending/other',true),f=>put(f.state,'sv_purchase_exterior_drafts/L/status','draft')]){const f=await fixture();mutate(f);await assert.rejects(()=>Model.prepare({operationId:f.op,read:f.read}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});}});
test('terminal replay needs no source read and produces no patch',async()=>{const f=await fixture();put(f.state,'sv_purchase_pending',{});const result=await Model.prepare({operationId:f.op,read:f.read});assert.equal(result.alreadyProcessed,true);assert.deepEqual(result.patch,{});assert.deepEqual(f.reads,['sv_purchase_pending']);});
test('real Guard capability commits only derived metadata and terminal replay commits nothing',async()=>{
 const f=await fixture(),Projector=require('../cotizador/purchase-commercial-projector'),{createLaborGuard,put:write,parts}=require('../cotizador/labor-guard');
 put(f.state,'sv_labor_config',{schema:1,ready:true,writerSchema:2});let commits=0;
 const store={read:f.read,exists:async p=>(await f.read(p))!==null,acquire:async lease=>put(f.state,'sv_labor_guard',lease),abort:async()=>{delete f.state.sv_labor_guard;},query:async()=>({}),commit:async(patch,lease,actor)=>{
  assert.equal(Projector.commitClaims(actor.purchaseCommercialProjectionProof,actor,lease,patch).svPurchaseCommercialProjectionOperationId,f.op);
  assert.equal(Object.keys(patch).some(p=>p.startsWith('sisventas/')),false);commits++;
  for(const [path,value]of Object.entries(patch)){const next=write(f.state,parts(path),value);for(const key of Object.keys(f.state))delete f.state[key];Object.assign(f.state,next);}
 }};
 const guard=createLaborGuard({store,now:()=>1000,uuid:()=> 'exterior-fence-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const projector=Projector.create({guard,store,enabled:true});assert.equal((await projector.process(f.op)).projected,true);assert.equal(commits,1);assert.deepEqual(await f.read(f.path),f.after);
 const Shape=require('../cotizador/purchase-exterior-source-shape');assert.equal((await f.read(Shape.recordPath(f.path))).sourceHash,F.sourceDigest(f.after));
 assert.equal((await projector.process(f.op)).alreadyProcessed,true);assert.equal(commits,1);
});

test('Finalizar sólo rehabilita informes si el historial conserva sus contribuciones',async()=>{
 const f=await fixture(),H=require('../cotizador/client-history-model');
 const records=Object.fromEntries(H.domains.map(d=>[d,d==='ventas'?{S:f.before}:{}]));
 const gen='history-exterior',build=()=>H.prepare({records,customers:{clients:{},index:{},structures:{}},owner:()=> 'actor',generation:gen});
 for(const [path,value]of Object.entries((await build()).patch))put(f.state,path,value);
 put(f.state,'sv_client_history_config',{schema:1,writerSchema:1,generation:gen,ready:true});
 const run=()=>Model.prepare({operationId:f.op,read:f.read});
 await assert.rejects(run(),{code:'SV_PAYMENT_INDEX_INVALID'});
 for(const [p,v] of Object.entries(require('../cotizador/payment-membership-index').buildIndex({},{generation:gen,ready:true}).patch))put(f.state,p,v);
 const plan=await run();
 assert.equal(plan.patch['sv_client_accounts_config/ready'],true);
 assert.ok(plan.snapshots.has(H.ROOT+'/sources/ventas/S'));
 assert.ok(!Object.keys(plan.patch).some(p=>p.startsWith('sv_client_history')));
 records.ventas.S=f.after;
 for(const [p,v] of Object.entries((await build()).patch))assert.deepEqual(F.normalizeRtdb(await f.read(p)),F.normalizeRtdb(v),p);
 const source=await f.read(H.ROOT+'/sources/ventas/S');
 source.row.totalCents=1;
 put(f.state,H.ROOT+'/sources/ventas/S',source);
 await assert.rejects(run(),e=>e.code==='SV_PURCHASE_COMMERCIAL_PROJECTION'||e.code==='SV_CLIENT_HISTORY_INCOMPLETE');
 assert.equal(await f.read('sv_client_accounts_config/ready'),false);
 assert.equal(await f.read('sv_purchase_pending/'+f.op),true);
});
