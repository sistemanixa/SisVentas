'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Contract=require('../cotizador/purchase-approval-contract'),Graph=require('../cotizador/sale-delete-target-index');
function input(){const path='sisventas/ventas/sale';return{operationId:'operation1',actorUid:'actor',authority:{role:'admin',permissionRevision:1,accessVersion:null},stamp:100,records:[{kind:'graph',path,graphKey:Graph.recordPath(path).split('/').at(-1),beforePresent:true,beforeSourceHash:'a'.repeat(64),afterSourceHash:'b'.repeat(64)}],targets:[{path:path+'/costoTotal',present:true,value:20},{path:path+'/_svPurchaseOperation',present:true,value:'operation1'}]};}
test('trusted approval has deterministic exact path lookups, bounded lifetime and private copies',()=>{const value=input(),result=Contract.create(value);assert.deepEqual(result.targetsByPath.sisventas.ventas.sale.costoTotal,{slot:'0',present:true,value:20});assert.deepEqual(result.recordsByPath.sisventas.ventas.sale,{slot:'0'});assert.equal(result.expiresAt,60100);value.targets[0].value=0;assert.equal(result.targets[0].value,20);});
test('foreign paths, missing operation pointer and invented sale revisions do not become approvals',()=>{
 for(const mutate of [v=>v.targets[0].path='sisventas/ventas/foreign/costoTotal',v=>v.targets.pop(),v=>v.records[0].beforeRevision=1,v=>v.records[0].graphKey='a'.repeat(64),v=>v.ttl=60001,v=>v.authority.role='vendedor']){const value=input();mutate(value);assert.throws(()=>Contract.create(value));}
});
test('inventory requires its operational revision protocol and never a fake Graph coordinate',()=>{
 const value=input(),record=value.records[0];record.path='sisventas/inventario_operativo/product';record.graphKey=null;record.kind='operational';record.beforeRevision=1;record.afterRevision=2;value.targets=value.targets.map(t=>({...t,path:t.path.replace('ventas/sale','inventario_operativo/product')}));assert.throws(()=>Contract.create(value));value.preconditions=value.targets.map(t=>({path:t.path,present:false})).concat(['general','reservado','enCompra','_svReadRevision'].map(field=>({path:record.path+'/'+field,present:true,value:1})));assert.equal(Contract.create(value).records[0].kind,'operational');delete record.beforeRevision;assert.throws(()=>Contract.create(value));
});
test('proof chains are generated from canonical slots, cannot be supplied by the requester and keep the first slot rooted',()=>{
 const value=input(),approval=Contract.create(value);assert.equal(Object.hasOwn(approval.targets[0],'previousSlot'),false);assert.equal(approval.targets[1].previousSlot,'0');assert.equal(approval.lastTargetSlot,'1');assert.equal(approval.lastPreconditionSlot,null);
 value.targets[1].previousSlot='1';assert.throws(()=>Contract.create(value));
});
