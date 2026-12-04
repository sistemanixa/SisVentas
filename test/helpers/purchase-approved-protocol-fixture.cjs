'use strict';
const Graph=require('../../cotizador/sale-delete-target-index'),Contract=require('../../cotizador/purchase-approval-contract'),Manifest=require('../../cotizador/purchase-scalar-manifest'),F=require('../../cotizador/sale-financial-dependencies-model'),Wire=require('../../cotizador/commercial-models/purchase-approved-wire.v1');
// Fictional canonical wire example. No credentials, network or write authority.
module.exports=function fixture({stamp=100,operationId='purchase_example_0001',uid='fixture_admin'}={}){
 const path='sisventas/ventas/sale_fixture';
 const before={id:'V-fixture',responsableUid:uid,total:121,subtotal:100,iva:21,items:[{cod:'P1',qty:1,punit:100,sub:100,costoTotalCompra:20}],costoTotal:20};
 const after={...structuredClone(before),items:[{...before.items[0],costoTotalCompra:24}],costoTotal:24,_svPurchaseOperation:operationId};
 const targets=Manifest.diff(path,before,after),records=[{kind:'graph',path,graphKey:Graph.recordPath(path).split('/').at(-1),beforeSourceHash:F.sourceDigest(before),afterSourceHash:F.sourceDigest(after),beforePresent:true}];
 const approval=Contract.create({operationId,actorUid:uid,authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:'purchase-costs',targets,records,stamp});
 const receipt={schema:1,operationId,actorUid:uid,approvalId:operationId,committed:true,proofs:{targets:Object.fromEntries(targets.map((_target,index)=>[String(index),true])),preconditions:{}}};
 const intent={schema:2,kind:'commercial-commit',operationId,actorUid:uid,at:{'.sv':'timestamp'},records};
 const envelope={['sv_purchase_receipts/'+operationId]:receipt,['sv_purchase_changes/'+operationId]:intent,['sv_purchase_pending/'+operationId]:true,sv_purchase_head:operationId,sv_purchase_commercial_active:operationId,'sv_sale_delete_relations/config/ready':false,'sv_commercial_pages_config/ready':false,'sv_client_accounts_config/ready':false};
 const patch=Wire.buildPatch(approval);
 return{approval,patch,receipt,intent,before,after,privateSource:{operationId,actorUid:uid,originals:[{path,present:true,value:before}]},pointers:[path+'/_svPurchaseOperation'],envelope};
};
