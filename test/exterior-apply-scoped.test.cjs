'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Flow=require('./helpers/purchase-planned-flow.cjs'),F=require('../cotizador/sale-financial-dependencies-model');
// Retired legacy oracle: separate sale/list REST transactions could leave a journal.
// Current equivalent: one atomic source commit, durable receipt, projection and same-ID replay.
async function fixture(){
 const sim={version:6,complete:true,parameters:{usd:100},rows:[{code:'P',sourceLine:0,needed:1,existing:0,requestedQty:1,qty:1,method:'exterior',agreed:2,providerKey:'F',provider:'Flytec'}],extras:[]};
 const flow=await Flow({listas_materiales:{L:{estado:'preparacion',ventaFbKey:'S',simuladorParaguay:sim}},ventas:{S:{id:'V-fixture',responsableUid:'fixture_admin',total:1000,subtotal:1000,items:[{cod:'P',qty:1,punit:1000,sub:1000,costoUnitarioCompra:500,costoTotalCompra:500}],audit:{old:{accion:'Anterior'}},comisionesGeneradas:{keep:7}}},proveedores:{F:{nombre:'Flytec',pais:'Paraguay',activo:true}}});
 return {flow,body:{listKey:'L',expectedHash:F.sourceDigest(flow.get('sisventas/listas_materiales/L'))},operationId:'apply_canonical_ack_fixture'};
}
test('un corte al finalizar retoma sin duplicar auditoría ni costo y conserva pago concurrente',async()=>{
 const {flow,body,operationId}=await fixture();
 await assert.rejects(()=>flow.commit('apply-costs',body,{operationId,loseAckBeforeProjection:true}),/acknowledgement lost before projection/);
 assert.equal(flow.get('sisventas/ventas/S/costoTotal'),200);assert.equal(flow.get('sv_purchase_pending/'+operationId),true);assert.equal(flow.commits.length,1);
 await flow.commit('apply-costs',body,{operationId});assert.equal(flow.get('sv_purchase_pending/'+operationId),null);
 // Once the first operation is projected, a later payment must survive terminal replay.
 flow.state.sisventas.ventas.S.pagado=100;const paid=flow.get('sisventas');await flow.commit('apply-costs',body,{operationId});
 assert.deepEqual(flow.get('sisventas'),paid);assert.equal(Object.keys(flow.get('sisventas/ventas/S/audit')).length,2);assert.equal(flow.get('sisventas/ventas/S/pagado'),100);assert.equal(flow.get('sisventas/ventas/S/items/0/costoUnitarioAntesPreparacion'),500);assert.deepEqual(flow.get('sisventas/ventas/S/comisionesGeneradas'),{keep:7});assert.equal(flow.get('sisventas/ventas/S/items/0/punit'),1000);assert.equal(flow.get('sisventas/ventas/S/total'),1000);assert.equal(flow.commits.length,1);
});
test('un pago ajeno entre commit y proyección no se sobrescribe ni se oculta como cierre exitoso',async()=>{
 const {flow,body,operationId}=await fixture();await assert.rejects(()=>flow.commit('apply-costs',body,{operationId,loseAckBeforeProjection:true}),/acknowledgement lost/);
 flow.state.sisventas.ventas.S.pagado=100;const paid=flow.get('sisventas');await assert.rejects(()=>flow.commit('apply-costs',body,{operationId}),{code:'SV_PURCHASE_COMMERCIAL_PROJECTION'});
 assert.deepEqual(flow.get('sisventas'),paid);assert.equal(flow.get('sv_purchase_pending/'+operationId),true);assert.equal(flow.commits.length,1);assert.equal(Object.keys(flow.get('sisventas/ventas/S/audit')).length,2);
});
