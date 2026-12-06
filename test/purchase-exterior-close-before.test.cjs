'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {reconstruct}=require('../cotizador/purchase-exterior-close-before'),Graph=require('../cotizador/sale-delete-target-index'),F=require('../cotizador/sale-financial-dependencies-model'),Wire=require('../js/core/purchase-exterior-direct-wire.v1');
function fixture(){const path='sisventas/ventas/S',before={id:'FICTICIA',items:[{cod:'P',qty:10,costoTotalCompra:1000}],costoTotal:1000,pagos:{old:400},_svReadRevision:2},after=structuredClone(before);after.items[0].costoTotalCompra=1400;after.costoTotal=1400;Object.assign(after,{_svReadRevision:3,_svReadOperation:'exterior_operation_001',_svPurchaseOperation:'exterior_operation_001'});const targets=Wire.difference(before,after);return{operationId:'exterior_operation_001',current:after,graph:Graph.image(path,before),before,record:{path,beforePresent:true,beforeRevision:2,afterRevision:3,graphKey:Graph.recordPath(path).split('/').at(-1),beforeSourceHash:F.sourceDigest(before),targets,lastTargetSlot:targets.length-1}};}
test('postcommit inverse reconstructs authenticated old source without an approval snapshot',()=>{const f=fixture();assert.deepEqual(F.normalizeRtdb(reconstruct(f)),F.normalizeRtdb(f.before));assert.equal(f.current.costoTotal,1400);assert.deepEqual(f.current.pagos,{old:400});});
test('changed current source, forged inverse and omitted old target fail protected authentication',()=>{for(const change of [f=>{f.current.pagos.old=401;},f=>{f.record.targets.find(t=>t.path==='costoTotal').oldValue=1;},f=>{f.record.targets=f.record.targets.filter(t=>t.path!=='items/0/costoTotalCompra').map((t,i)=>({...t,targetSlot:i}));f.record.lastTargetSlot=f.record.targets.length-1;},f=>{f.current._svReadOperation='another_operation';}]){const f=fixture();change(f);assert.throws(()=>reconstruct(f),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});}});
test('duplicate paths and object-valued inverse evidence are rejected',()=>{const f=fixture();f.record.targets.push({...f.record.targets[0],targetSlot:f.record.targets.length});f.record.lastTargetSlot++;assert.throws(()=>reconstruct(f));const other=fixture();other.record.targets[0].oldValue={unsafe:true};assert.throws(()=>reconstruct(other));});
test('a new order reconstructs exact absence and rejects any residual or invented previous leaf',()=>{
 const path='sisventas/ordenes/new_order',operationId='exterior_operation_001',current={numero:'OC-ficticia',estado:'recibida',items:[{codigo:'P',cantidadRecibida:1}],_svReadRevision:1,_svReadOperation:operationId,_svPurchaseOperation:operationId},targets=Wire.difference(null,current),record={path,beforePresent:false,beforeRevision:0,afterRevision:1,graphKey:Graph.recordPath(path).split('/').at(-1),targets,lastTargetSlot:targets.length-1},args={operationId,record,current,graph:null};
 assert.equal(reconstruct(args),null);
 assert.throws(()=>reconstruct({...args,current:{...current,untrackedValue:999}}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
 const wrong=structuredClone(record);wrong.targets[0].oldPresent=true;wrong.targets[0].oldValue='previous value';assert.throws(()=>reconstruct({...args,record:wrong}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
});

test('new inventory also requires an absent source after inverse reconstruction',()=>{
 const path='sisventas/inventario_operativo/nuevo',operationId='exterior_operation_002';
 const current={general:1,reservado:0,_svReadRevision:1,_svReadOperation:operationId,_svPurchaseOperation:operationId};
 const targets=Wire.difference(null,current),record={path,beforePresent:false,beforeRevision:0,afterRevision:1,targets,lastTargetSlot:targets.length-1};
 const args={operationId,record,current,graph:null};
 assert.equal(reconstruct(args),null);
 assert.throws(()=>reconstruct({...args,current:{...current,untrackedValue:999}}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
 const wrong=structuredClone(record);Object.assign(wrong.targets.find(target=>target.path==='general'),{oldPresent:true,oldValue:91});
 assert.throws(()=>reconstruct({...args,record:wrong}),{code:'SV_EXTERIOR_PROJECTION_REVIEW'});
});
