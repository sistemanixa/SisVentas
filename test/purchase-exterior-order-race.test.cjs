'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Planner=require('../cotizador/purchase-business-planner'),F=require('../cotizador/sale-financial-dependencies-model');
const path='sisventas/ordenes/ord';
function fixture(kind,status){
 const order={estado:'borrador',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:0}]};
 const request={schema:1,operationId:'attempt001',kind,input:{orderKey:'ord',expectedHash:F.sourceDigest(order),status,providerKey:'pv',items:[]}};
 const run=sequence=>Planner.plan({request,actor:'admin',stamp:100,read:async p=>{
  if(p===path)return structuredClone(sequence.length>1?sequence.shift():sequence[0]);
  if(p==='sisventas/inventario_operativo/p')return {general:5,enCompra:2,stockFlowRevision:1};
  return null;
 }});
 return {order,run};
}
for(const [kind,status] of [['order-status','enviada'],['order-status','cancelada'],['order-delete',undefined]]){
 test('rechaza cambio entre lectura del hash y plan '+kind+' '+status,async()=>{
  const {order,run}=fixture(kind,status);
  const fresh=await run([order]);a.ok(fresh.records.some(r=>r.path===path));
  await a.rejects(run([order,{...order,_svReadRevision:2}]),e=>e.statusCode===409);
 });
}
test('recepción parcial intercalada no cancela el resto sin revisión del operador',async()=>{
 const {order,run}=fixture('order-status','cancelada');
 const partial={estado:'recepcion_parcial',recepciones:[{id:'rx'}],items:[{...order.items[0],cantidadRecibida:1}]};
 await a.rejects(run([order,partial]),e=>e.statusCode===409);
});
