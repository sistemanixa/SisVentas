'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./helpers/purchase-approved-v3-receipt-fixture.cjs'),Wire=require('../js/core/purchase-approved-wire.v1');
test('V3 actual receipt derives four-domain scalar targets and chained record proofs without changing originals',async()=>{
 const f=await fixture({stamp:100});assert.equal(f.approval.schema,2);assert.equal(f.approval.records.length,4);assert.equal(f.approval.lastRecordSlot,'3');assert.equal(f.patch['sv_purchase_changes/'+f.approval.operationId].schema,3);assert.deepEqual(f.patch['sv_purchase_receipts/'+f.approval.operationId].proofs.records,{'0':true,'1':true,'2':true,'3':true});assert.equal(f.afterRecords['sisventas/ventas/sale'].costoTotal,24);assert.equal(f.afterRecords['sisventas/inventario_operativo/product'].reservado,2);assert.equal(f.state.sisventas.ventas.sale.costoTotal,20);assert.equal(f.approval.records[3].previousSlot,'2');
 for(const mutate of [a=>a.records[2].previousSlot='0',a=>a.lastRecordSlot='2',a=>delete a.records[1]]){const a=structuredClone(f.approval);mutate(a);assert.throws(()=>Wire.buildPatch(a));}
});

test('V3 permits bounded large preparations while V2 retains its original limits',()=>{
 const Contract=require('../cotizador/purchase-approval-contract'),Graph=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model');
 const records=[],targets=[];for(let i=0;i<64;i++){const path='sisventas/ventas/sale'+i;records.push({kind:'graph',path,graphKey:Graph.recordPath(path).split('/').at(-1),beforePresent:true,beforeSourceHash:F.sourceDigest({id:i}),afterSourceHash:F.sourceDigest({id:i,next:true})});targets.push({path:path+'/_svPurchaseOperation',present:true,value:'operation1'});for(let j=0;j<9;j++)targets.push({path:path+'/audit/event'+j+'/ts',present:true,value:100});}
 const input={schema:2,operationId:'operation1',actorUid:'admin',authority:{role:'admin',permissionRevision:1,accessVersion:null},stamp:100,records,targets};const approval=Contract.create(input);assert.equal(approval.targets.length,640);assert.equal(Wire.buildPatch(approval)['sv_purchase_receipts/operation1'].proofs.records['63'],true);assert.throws(()=>Contract.create({...input,schema:1}));assert.throws(()=>Contract.create({...input,records:[...records,{...records[0],path:'sisventas/ventas/extra'}]}));
});
