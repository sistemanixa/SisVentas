'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-confirmation-plan');
function fixture(){return{operationId:'operation1',listKey:'list',actor:'admin',stamp:100,date:'2026-12-04',list:{numero:'LM1',estado:'preparacion',ventaFbKey:'sale',ventaId:'V1',items:[{productoKey:'product',codigo:'P1',linea:0,proveedorKey:'provider',cantidadNecesaria:2,incluir:true}],simuladorParaguay:{version:6,complete:true,chosen:'remote',parameters:{usd:1000},result:{remoteAllocation:[0]},rows:[{key:'product|0|provider',code:'P1',description:'Ficticio',provider:'Provider',providerKey:'provider',productKey:'product',qty:1,needed:2,existing:1,include:true,usd:10,sourceLine:0,baselineUnit:8}],extras:[]}},sales:{sale:{id:'V1',total:100,iva:false,responsableUid:'original',items:[{cod:'P1',qty:2,punit:50,sub:100}]}},inventory:{product:{general:2,reservado:3,enCompra:0,asignaciones:{foreign:{reservado:3,consumido:0,liberado:0}}}},orders:{plan_list_provider_venta:null}};}
test('confirmation derives orders, stock reservation and sale/list references as one pure plan',()=>{
 const input=fixture(),before=structuredClone(input),result=Model.plan(input);assert.deepEqual(input,before);
 assert.equal(result.inventory.product.general,1);assert.equal(result.inventory.product.reservado,4);assert.equal(result.inventory.product.enCompra,1);assert.deepEqual(result.inventory.product.asignaciones.foreign,before.inventory.product.asignaciones.foreign);
 assert.equal(result.orders.plan_list_provider_venta.generacionPendiente,false);assert.deepEqual(result.sales.sale.ordenesCompraIds,['plan_list_provider_venta']);assert.equal(result.sales.sale.total,100);assert.equal(result.sales.sale.responsableUid,'original');assert.equal(result.list.compraConfirmacion.estado,'completa');
});
test('conflicting order, changed sale quantities, insufficient stock and unresolved split reject the complete plan',()=>{
 for(const mutate of [v=>v.orders.plan_list_provider_venta={estado:'borrador'},v=>v.sales.sale.items[0].qty=3,v=>v.inventory.product.general=0,v=>v.list.splitBase={jointKey:'joint'},v=>v.list.ventaFbKey='foreign',v=>v.inventory.product.operaciones={operation1:1}]){const input=fixture();mutate(input);const before=structuredClone(input);assert.throws(()=>Model.plan(input));assert.deepEqual(input,before);}
});
test('previously confirmed plan cannot reserve stock a second time',()=>{
 const input=fixture(),result=Model.plan(input);input.list=result.list;input.sales=result.sales;input.inventory=result.inventory;input.orders=result.orders;assert.throws(()=>Model.plan(input));
});
