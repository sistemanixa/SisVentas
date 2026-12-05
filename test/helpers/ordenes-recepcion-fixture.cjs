'use strict';

const planner=require('../../cotizador/purchase-commercial-request');

function fixture(){
 const item={productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,
  costoUnitario:10,sourceLine:0,sourceSaleQty:2,sourceOriginalUnit:10};
 const records={
  'sisventas/ordenes/order':{estado:'borrador',proveedor:'Presupuestado',proveedorKey:'quoted',ventaFbKey:'sale',items:[item]},
  'sisventas/ventas/sale':{subtotal:100,iva:21,total:121,responsableUid:'original',
   items:[{cod:'P1',productoKey:'product',qty:2,punit:50,costoUnitarioCompra:10,costoTotalCompra:20}]},
  'sisventas/inventario_operativo/product':{general:1,reservado:0,enCompra:2}
 };
 const lines=[{index:0,expectedItem:structuredClone(item),quantity:1,unitCost:12.5,
  provider:'Proveedor real',providerKey:'received'}];
 const plan=(kind,input,source=records)=>planner.plan({
  request:{kind,orderKey:'order',operationId:kind==='receipt'?'receipt_fixture':'reconcile_fixture',...input},
  read:async key=>source[key]??null,actor:'fixture',stamp:kind==='receipt'?100:200
 });
 return {records,lines,plan};
}
module.exports=fixture;
