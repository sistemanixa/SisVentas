'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const summary=ot=>require('../cotizador/record-list-model').summary('ordenes_trabajo',ot);
const model=require('../js/core/stock-clean.v1');
const {build}=require('../js/core/stock-clean-ot-patch.v1');
const lifecycle=require('../cotizador/ot-lifecycle-model');
const base='sisventas/ordenes_trabajo/ot',mirror='sisventas/listados_resumen/ordenes_trabajo/ot';
const row=(i,instalada,devueltaPendiente=0)=>({rowKey:String(i),productKey:'p',
 target:{instalada,devueltaPendiente,enTecnico:0,danada:0,faltante:0}});
function setup(){
 const tree={},sale={id:'V1',otId:'ot',total:100,costoTotal:21,comisionTotal:5,pagos:[{monto:40}]};
 const checks=Object.fromEntries(Object.entries(lifecycle.CHECK_COUNTS).map(([k,n])=>[k,Array(n).fill(true)]));
 const original={id:'OT1',ventaId:sale.id,ventaFbKey:'v',checks,materiales:[2,1].map(vendida=>({
  productoKey:'p',vendida,entregada:0,instalada:0,costoUnitarioCompra:7
 }))};
 set(tree,base,original);set(tree,mirror,summary(original));
 const authority={uid:'actor',role:'admin',permissionRevision:4,accessVersion:1};
 const actor={uid:authority.uid,name:'Operador ficticio',otKey:'ot'};
 let n=0;
 function apply(kind,lines){
  const patch=build({model,kind,lines,original:get(tree,base),otKey:'ot',operationId:'op'+(++n),
   cutId:'prueba',authority,actorName:actor.name,at:Date.UTC(2026,11,13)+n,
   inventory:kind==='delivery'?{p:{general:5,stockFlowRevision:1}}:{}});
  for(const [path,value] of Object.entries(patch)){
   if(kind==='custody')a.ok(path.startsWith(base+'/')||path.startsWith(mirror+'/'),path);
   set(tree,path,value);
  }
  a.deepEqual(summary(get(tree,base)),get(tree,mirror));
  return get(tree,base);
 }
 const delivered=apply('delivery',[2,1].map((quantity,i)=>({rowKey:String(i),productKey:'p',quantity})));
 const stock=get(tree,'sisventas/inventario_operativo/p');
 a.equal(stock.general,2);a.equal(stock.stockFlowRevision,2);
 function render(...lines){
  const ot=apply('custody',lines);
  a.deepEqual(get(tree,'sisventas/inventario_operativo/p'),stock);
  a.deepEqual(ot.remitosEntrega,delivered.remitosEntrega);
  a.deepEqual(ot.materiales.map(m=>m.costoUnitarioCompra),[7,7]);
  return ot;
 }
 function close(){
  const before=structuredClone(sale),ot=get(tree,base);
  try{return lifecycle.plan({before:ot,sale,others:{},kind:'close',changes:{conformidadCliente:'conforme'},
   actor,at:'2026-12-13T13:00:00Z'});}
  finally{a.deepEqual(sale,before);a.deepEqual(get(tree,base),ot);}
 }
 return {render,close};
}
test('una unidad sin clasificar impide el cierre aunque se rinda la otra fila',()=>{
 const f=setup(),ot=f.render(row(0,1),row(1,1));
 a.equal(ot.custodiaRendida,false);a.equal(ot.materiales[0].custodiaClasificada,false);
 a.throws(f.close,/rendición/);
});
test('dos filas del mismo SKU en dos pasos, la segunda completa la primera',()=>{
 const f=setup(),partial=f.render(row(0,2));
 a.equal(partial.custodiaRendida,false);a.throws(f.close,/rendición/);
 const full=f.render(row(1,1));
 a.equal(partial.materiales[0].custodiaClasificada,true);a.equal(partial.materiales[1].custodiaClasificada,false);
 a.equal(full.custodiaRendida,true);
 a.deepEqual(full.materiales.map(m=>m.custodiaClasificada),[true,true]);
 a.equal(f.close().saleStatus.estadoInst,'instalado');
});
test('dos filas instaladas en orden inverso cierran sin observaciones',()=>{
 const f=setup(),ot=f.render(row(1,1),row(0,2));
 const result=f.close();a.equal(ot.custodiaRendida,true);
 a.equal(result.ot.estado,'completada');a.equal(result.saleStatus.estadoInst,'instalado');
});
test('devolución pendiente clasifica sin acreditar stock ni declarar venta instalada',()=>{
 const f=setup(),ot=f.render(row(0,1,1),row(1,1));
 a.equal(ot.materiales[0].devueltaPendiente,1);a.equal(ot.materiales[0].devuelta??0,0);
 const result=f.close();a.equal(ot.custodiaRendida,true);
 a.equal(result.ot.estado,'con_observaciones');a.equal(result.saleStatus.estadoInst,'en_instalacion');
});
