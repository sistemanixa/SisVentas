'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Issuer=require('../cotizador/purchase-commercial-issuer'),Graph=require('../cotizador/sale-delete-target-index'),{createLaborGuard,child,parts,put}=require('../cotizador/labor-guard');
async function fixture(){
 const before={id:'V1',total:121,subtotal:100,iva:21,items:[{cod:'P1',qty:1,punit:100,sub:100,costoTotalCompra:20}],costoTotal:20};
 const state={sv_labor_config:{schema:1,ready:true,writerSchema:2},sv_chat_roles:{admin:{activo:true,rol:'admin'}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{detalle:true,balancecompra:true,ordenes:true},acciones:{ventas:{corregirCosto:true}}}},sv_purchase_protocol:{config:{schema:1,ready:true}},sv_purchase_requests:{operation1:{schema:1,operationId:'operation1',actorUid:'admin',role:'admin',permissionRevision:1,kind:'fixture',input:{saleKey:'sale'}}},sisventas:{ventas:{sale:before}}};
 function set(path,value){const next=put(state,parts(path),value);for(const name of Object.keys(state))delete state[name];Object.assign(state,next);}
 const built=await Graph.prepare(Object.fromEntries(Graph.roots.map(path=>[path,path==='sisventas/ventas'?{sale:before}:null])),{generation:'fixture-generation'});for(const [path,value]of Object.entries(built.patch))set(path,value);
 const f={state,set,commits:0,mutate:false};
 const store={read:async path=>structuredClone(child(state,parts(path))),exists:async path=>child(state,parts(path))!==null,query:async()=>({}),acquire:async lease=>set('sv_labor_guard',lease),abort:async()=>set('sv_labor_guard',null),commit:async(patch,lease,actor)=>{
  const claims=Issuer.commitClaims(actor.purchaseApprovalProof,actor,lease,patch);assert.equal(claims.svPurchaseCommercialApprovalOperationId,'operation1');assert.equal(Object.keys(patch).some(path=>path.startsWith('sisventas/')),false);f.commits++;for(const [path,value]of Object.entries(patch))set(path,value);
 }};
 const guard=createLaborGuard({store,now:()=>1000,uuid:()=> 'fence-approval-1',commercialPages:true,clientAccounts:true,saleDeleteRelations:true,purchaseProjections:true,purchaseCommercialWrites:true});
 const planner=async({read})=>{const before=await read('sisventas/ventas/sale'),after=structuredClone(before);after.costoTotal=24;after.items[0].costoTotalCompra=24;if(f.mutate)set('sv_permisos/admin/acciones/ventas/corregirCosto',false);return{purpose:'purchase-costs',records:[{path:'sisventas/ventas/sale',before,after}]};};
 f.issuer=Issuer.create({guard,store,planner,enabled:true,now:()=>1000});return f;
}
test('real Guard approval issuer emits only immutable authority and private snapshots, never the business write',async()=>{
 const f=await fixture(),before=structuredClone(f.state.sisventas);const result=await f.issuer.process('operation1');assert.equal(result.approved,true);assert.equal(f.commits,1);assert.deepEqual(f.state.sisventas,before);assert.equal(f.state.sv_purchase_approvals.operation1.actorUid,'admin');assert.equal(f.state.sv_purchase_approvals.operation1.patch['sisventas/ventas/sale/costoTotal'],24);assert.equal((await f.issuer.process('operation1')).approved,true);assert.equal(f.commits,1);
 assert.throws(()=>Issuer.consume({operationId:'operation1'},{}));assert.throws(()=>Issuer.commitClaims({}, {}, {}, {}));
});
test('revoked permission, reset and concurrent authority change produce no approval',async()=>{
 for(const change of [f=>f.set('sv_permisos/admin/acciones/ventas/corregirCosto',false),f=>f.set('sv_access_resets/admin',{required:true,version:2}),f=>f.mutate=true]){const f=await fixture();change(f);await assert.rejects(()=>f.issuer.process('operation1'));assert.equal(f.commits,0);assert.equal(f.state.sv_purchase_approvals,undefined);}
});
