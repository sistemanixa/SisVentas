'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks'),make=require('./helpers/purchase-approved-v3-business-volume-input.cjs'),strict=require('./helpers/purchase-v3-strict-module-scope.cjs');
const sourceRoot=process.env.SV_PURCHASE_V3_SOURCE_ROOT,rawRoot=process.env.SV_PURCHASE_V3_RAW_ROOT||null,missing=!sourceRoot?'SV_PURCHASE_V3_SOURCE_ROOT requerido':null;
test('BusinessPlanner receipt61 usa límites del protocolo y produce aprobación completa',{skip:missing||false},async t=>{
 const guard=rawRoot?strict(rawRoot):null,modelRoot=rawRoot||path.join(sourceRoot,'cotizador'),started=performance.now();
 try{
  // Explicit roots only: configured RAW imports must fail rather than use Git.
  const files=['purchase-business-planner.js','purchase-commercial-request.js'],plannerHashes=Object.fromEntries(files.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(modelRoot,file))).digest('hex')]));
  const Business=require(path.join(modelRoot,'purchase-business-planner')),Materializer=require(path.join(modelRoot,'purchase-approval-materializer')),Contract=require(path.join(modelRoot,'purchase-approval-contract')),Wire=require(rawRoot?path.join(rawRoot,'commercial-models/purchase-approved-wire.v1.js'):path.join(sourceRoot,'js/core/purchase-approved-wire.v1.js'));
  const f=await make({sourceRoot,rawRoot}),before=structuredClone(f.state),requestBefore=structuredClone(f.request),invoke=()=>Business.plan({request:f.request,read:f.read,query:f.query,actor:f.request.actorUid,stamp:100});
  await t.test('schema2 genera64 originales y más de512 hojas/precondiciones mediante Request real',async()=>{
   const planned=await invoke();assert.equal(planned.records.length,64);assert.equal(planned.purpose,'purchase-receipt');assert.equal(planned.preconditions.length,3);assert.equal(new Set(planned.preconditions.map(row=>row.path)).size,3);assert.equal(planned.records.find(row=>row.path==='sisventas/listas_materiales/list').after.recibidaEn,100);
   const materialized=await Materializer.prepare({operationId:f.request.operationId,actorUid:f.request.actorUid,authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:planned.purpose,records:planned.records,preconditions:planned.preconditions,read:f.read,stamp:100,approvalSchema:2}),approval=materialized.approval,patch=Wire.buildPatch(approval);
   assert.equal(approval.schema,2);assert.equal(approval.records.length,64);assert.equal(approval.lastRecordSlot,'63');assert(approval.targets.length>512&&approval.targets.length<=4096);assert(approval.preconditions.length>512&&approval.preconditions.length<=4096);assert.equal(approval.targets.length,2782);assert.equal(approval.preconditions.length,918);
   const revisionPath='sisventas/ventas/sale/_svReadRevision',operationPath='sisventas/ventas/sale/_svReadOperation',revisionTargets=approval.targets.filter(row=>row.path===revisionPath||row.path===operationPath);
   assert.equal(before.sisventas.ventas.sale._svReadRevision??0,0);
   assert.deepEqual(revisionTargets.map(({path,present,value})=>({path,present,value})).sort((a,b)=>a.path.localeCompare(b.path)),[
    {path:operationPath,present:true,value:f.request.operationId},
    {path:revisionPath,present:true,value:1}
   ]);
   assert.equal(approval.targets.filter(row=>row.path!==revisionPath&&row.path!==operationPath).length,2780);
   assert.equal(patch[revisionPath],1);assert.equal(patch[operationPath],f.request.operationId);
   assert.deepEqual(patch['sv_purchase_changes/'+f.request.operationId].at,{'.sv':'timestamp'});assert.equal(patch['sv_purchase_changes/'+f.request.operationId].schema,3);assert.equal(Object.keys(patch['sv_purchase_receipts/'+f.request.operationId].proofs.records).length,64);
   assert(approval.targets.some(row=>row.path==='sisventas/listas_materiales/list/recibidaEn'&&row.value===100));assert(approval.preconditions.some(row=>row.path==='sisventas/proveedores/provider/nombre'&&row.value==='Proveedor ficticio'));assert(approval.preconditions.some(row=>row.path==='sv_sale_delete_relations/v1/coverage/revision'));assert.equal(f.trace.queries.length,1);assert.deepEqual(f.trace.queries[0],{location:'sisventas/ordenes',field:'listaMaterialesId',value:'list'});
   assert.deepEqual(f.state,before);assert.deepEqual(f.request,requestBefore);
   const targets=approval.targets.map(({previousSlot,...row})=>row),conditions=approval.preconditions.map(({previousSlot,...row})=>row),records=approval.records.map(({previousSlot,...row})=>row);
   assert.throws(()=>Contract.create({schema:1,operationId:f.request.operationId,actorUid:f.request.actorUid,authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:planned.purpose,targets,preconditions:conditions,records,stamp:100}),error=>['SV_PURCHASE_MANIFEST','SV_PURCHASE_APPROVAL_CONTRACT'].includes(error.code));
   console.log(JSON.stringify({businessVolumeNodeOnly:true,rawConfigured:!!rawRoot,records:approval.records.length,targets:approval.targets.length,preconditions:approval.preconditions.length,patchBytes:Buffer.byteLength(JSON.stringify(patch)),inputModuleHashes:f.measure.moduleHashes}));
  });
  await t.test('schema1 conserva límites anteriores y no produce aprobación para este lote',async()=>{f.state.sv_purchase_protocol.config.approvalSchema=1;await assert.rejects(invoke(),error=>error.code==='SV_PURCHASE_MANIFEST');});
  await t.test('ausencia del selector v3 no permite que el solicitante elija4096',async()=>{delete f.state.sv_purchase_protocol.config.approvalSchema;f.request.input.maxTargets=4096;await assert.rejects(invoke(),error=>error.code==='SV_PURCHASE_MANIFEST');delete f.request.input.maxTargets;});
  for(const [file,hash]of Object.entries(f.measure.moduleHashes))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(f.modulePaths[file])).digest('hex'),hash);
  for(const [file,hash]of Object.entries(plannerHashes))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(modelRoot,file))).digest('hex'),hash);
  console.log(JSON.stringify({businessVolumeNodeMs:performance.now()-started,plannerHashes,rawDependencyModules:guard?.loaded.size??null,notIssuerOrNative:true}));
 }finally{guard?.close();}
});
