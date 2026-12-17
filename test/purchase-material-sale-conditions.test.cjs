'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Flow=require('./helpers/purchase-planned-flow.cjs');
const Graph=require('../cotizador/sale-delete-target-index');
const Materializer=require('../cotizador/purchase-approval-materializer');
const Wire=require('../js/core/purchase-approved-wire.v1');
for(const purpose of ['purchase-order','purchase-costs','purchase-delete']){
 test(purpose+' conserva el valor previo de cada destino de venta y prueba de lectura',async()=>{
  const path='sisventas/ventas/venta',operationId='fixture_materiales_002';
  const tree={sisventas:{ventas:{venta:{id:'V2',compraEstado:'preparacion',listaMaterialesId:'lista',_svReadRevision:3,
   items:[{productoKey:'p',qty:1,costoUnitarioCompra:0,costoTotalCompra:0}]}}}};
  for(const root of Graph.roots){let obj=tree;for(const key of root.split('/'))obj=obj[key]??={};}
  const flow=await Flow(tree.sisventas),before=flow.get(path),after=structuredClone(before);
  if(purpose==='purchase-costs')Object.assign(after.items[0],{costoUnitarioCompra:12.25,costoTotalCompra:12.25});
  else if(purpose==='purchase-delete')delete after.listaMaterialesId;
  else after.compraEstado='ordenada';
  const {approval}=await Materializer.prepare({purpose,actorUid:'fixture_admin',operationId,
   authority:{role:'admin',permissionRevision:1,accessVersion:null},records:[{path,before,after}],read:flow.read,stamp:Date.now(),approvalSchema:2});
  const wire=Wire.buildPatch(approval),proof=wire['sv_purchase_receipts/'+operationId].proofs.preconditions;
  assert(Object.keys(approval.targets).length>=2);
  for(const target of Object.values(approval.targets)){
   const entries=Object.entries(approval.preconditions).filter(([,c])=>c.path===target.path);
   assert.equal(entries.length,1,target.path);
   const [slot,c]=entries[0],old=flow.get(target.path);
   assert.equal(c.present,old!=null);assert.equal(c.value??null,old??null);assert(proof[slot]);
   assert.equal(wire[target.path],target.present?target.value:null);
  }
 });
}
