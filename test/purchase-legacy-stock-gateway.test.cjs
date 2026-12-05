'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createRequire}=require('node:module');

const source=process.env.SV_PURCHASE_STOCK_INTERLOCK_SOURCE||path.resolve(__dirname,'../cotizador');
const deps=process.env.SV_PURCHASE_STOCK_INTERLOCK_DEPS||source;
const requireActual=createRequire(path.join(deps,'labor-write-gateway.js'));
const gatewayFile=path.join(source,'labor-write-gateway.js');
const gatewayModule={exports:{}};
new vm.Script('(function(require,module){'+fs.readFileSync(gatewayFile,'utf8')+'\n})',{filename:gatewayFile}).runInThisContext()(
 name=>name==='./purchase-legacy-stock-gateway'?require(path.join(source,'purchase-legacy-stock-gateway.js')):requireActual(name),gatewayModule);
const {createLaborWriteGateway}=gatewayModule.exports;
const schemaPath='sv_purchase_protocol/config/approvalSchema';
const inventory='sisventas/inventario_operativo/product';
const mirror='sisventas/compras_resumen/inventario_operativo/product';
const orderRoots=['sisventas/ordenes','sisventas/compras_resumen/ordenes'];
const actor={uid:'fixture',claims:{uid:'fixture'}};
const conflict={code:'SV_CAS_CONFLICT'},paused={code:'SV_PURCHASE_LEGACY_STOCK'};

function fixture({schema=2,enabled=true,before=4,onBeforeCommit}={}){
 const original=new Map([[schemaPath,schema],[inventory+'/enCompra',before],[mirror+'/enCompra',before]]);
 const reads=[],fresh=[],checks=[],staged=[],commits=[];
 const read=(values,log)=>async p=>{log.push(p);return values.has(p)?values.get(p):null;};
 const guard={affects:()=>true,run:async(_options,work)=>{
  const value=await work({get:read(original,reads),beforeCommit:fn=>checks.push(fn),update:async patch=>staged.push(patch)});
  const latest=new Map(original);
  onBeforeCommit?.(latest);
  for(const fn of checks)await fn({readFresh:read(latest,fresh)});
  commits.push(...staged);
  return value;
 }};
 const gateway=createLaborWriteGateway({auth:{},db:{},guard,store:{},enabled:true,purchaseCommercialWrites:enabled});
 return {write:(p,value)=>gateway.write(actor,{id:'fixture123',kind:'set',path:p,value}),reads,fresh,staged,commits};
}

test('legacy gateway cannot change enCompra through its leaf, record, record deletion or enclosing roots',async()=>{
 for(const root of [inventory,mirror]){
  for(const [p,value] of [[root+'/enCompra',5],[root,{general:9,enCompra:5}],[root,null],[root+'/enCompra',null],[root+'/enCompra/nested',5]]){
   const f=fixture();await assert.rejects(f.write(p,value),paused);
   assert.deepEqual(f.staged,[]);assert.deepEqual(f.commits,[]);
  }
 }
 for(const root of ['sisventas/inventario_operativo','sisventas/compras_resumen/inventario_operativo','sisventas/compras_resumen']){
  const f=fixture();await assert.rejects(f.write(root,null),paused);assert.deepEqual(f.commits,[]);
 }
});
test('legacy gateway denies the first write of a manual purchase and direct order modifications',async()=>{
 for(const root of orderRoots){
  for(const [p,value] of [[root+'/manual_fixture',{estado:'borrador',items:[{cantidadOrdenada:3}]}],
   [root+'/manual_fixture/estado','enviada'],[root+'/manual_fixture',null],[root,null]]){
   const f=fixture();
   await assert.rejects(f.write(p,value),{code:'SV_PURCHASE_LEGACY_ORDER'});
   assert.deepEqual(f.reads,[schemaPath]);assert.deepEqual(f.staged,[]);assert.deepEqual(f.commits,[]);
  }
 }
 const combined=fixture();
 await assert.rejects(combined.write('sisventas/compras_resumen',null),paused);
 assert.deepEqual(combined.commits,[]);
});
test('legacy purchase order traffic follows the flag and the protocol transition',async()=>{
 for(const settings of [{enabled:false},{schema:1}]){
  const f=fixture(settings);
  await f.write(orderRoots[0]+'/manual_fixture',{estado:'borrador'});
  assert.equal(f.commits.length,1);
 }
 const delayed=fixture({schema:1,onBeforeCommit:latest=>latest.set(schemaPath,2)});
 await assert.rejects(delayed.write(orderRoots[0]+'/manual_fixture',{estado:'borrador'}),conflict);
 assert.deepEqual(delayed.commits,[]);
});
test('unchanged enCompra and absent-to-zero preserve separate inventory changes',async()=>{
 for(const [before,value] of [[4,{enCompra:4,general:6,reservado:2}],[0,{general:5,enCompra:0}],[null,{general:5,enCompra:0}]]){
  const f=fixture({before});assert.equal((await f.write(inventory,value)).committed,true);
  assert.deepEqual(f.reads,[schemaPath,inventory+'/enCompra']);
  assert.deepEqual(f.fresh,[schemaPath,inventory+'/enCompra']);
  assert.equal(f.commits.length,1);
 }
 for(const p of [inventory+'/rendicionesOT/op',inventory+'/general','sisventas/pagos/payment','sisventas/comisiones_generacion/fixture','sisventas/ordenes_trabajo/ot']){
  const f=fixture();assert.equal((await f.write(p,5)).committed,true);
  assert.deepEqual(f.reads,[]);assert.deepEqual(f.fresh,[]);
 }
});
test('flag-disabled or existing older protocol preserve older processing',async()=>{
 const a=fixture({enabled:false});await a.write(inventory+'/enCompra',5);assert.deepEqual(a.reads,[]);assert.equal(a.commits.length,1);
 const b=fixture({schema:1});await b.write(inventory+'/enCompra',5);assert.deepEqual(b.reads,[schemaPath]);assert.equal(b.commits.length,1);
});
test('schema cutover or inventory CAS change before commit rejects with zero commits',async()=>{
 for(const [schema,mutate,value] of [[1,latest=>latest.set(schemaPath,2),5],[2,latest=>latest.set(inventory+'/enCompra',5),4],[2,latest=>latest.set(inventory+'/enCompra',null),4]]){
  const f=fixture({schema,onBeforeCommit:mutate});
  await assert.rejects(f.write(inventory+'/enCompra',value),conflict);assert.equal(f.commits.length,0);
 }
});
