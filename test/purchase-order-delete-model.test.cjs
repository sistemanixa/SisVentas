'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{prepareOrderDeletion}=require('../cotizador/purchase-order-delete-model');
const Money=require('../cotizador/commercial-models/commercial-money');

test('fractional inventory subtraction preserves exact decimal quantities',()=>{const input=fixture();delete input.order.ventaFbKey;delete input.order.listaMaterialesId;input.order.items[0].cantidadOrdenada=0.3;input.order.items[0].cantidadRecibida=0.1;input.inventoryByKey.p={enCompra:0.2,general:0.1};const result=prepareOrderDeletion(input);assert.deepEqual(result.patch['sisventas/inventario_operativo/p'],{enCompra:0,general:0});});
test('accounting total closes decimal sum without rewriting precise snapshots',()=>{const input=fixture(),line=input.sale.items[0];Object.assign(line,{qty:1,costoTotalPresupuestado:0.1,costoUnitarioPresupuestado:0.1});input.sale.items.push({qty:1,costoTotalCompra:0.2});const before=structuredClone(input),result=prepareOrderDeletion(input).patch['sisventas/ventas/s'];assert.equal(result.costoTotal,0.3);assert.equal(result.items[0].costoUnitarioCompra,0.1);assert.deepEqual(input,before);});
test('contradictory unit and total snapshots reject without modifying source',()=>{const input=fixture();Object.assign(input.sale.items[0],{qty:1,costoTotalPresupuestado:1,costoUnitarioPresupuestado:99});const before=structuredClone(input);assert.throws(()=>prepareOrderDeletion(input),/snapshots/);assert.deepEqual(input,before);});
test('stock and purchase preparation must reconcile with snapshot before rollback',()=>{const input=fixture();Object.assign(input.sale.items[0],{qty:1,costoTotalPresupuestado:1,costoUnitarioPresupuestado:1,cantidadCompraReal:0.5,preparacionCompra:{cantidadStock:0.5,cantidadComprar:0.5,costoStockUnitario:10,costoCompraUnitario:30}});input.order.items[0].cantidadRecibida=0.5;const before=structuredClone(input);assert.throws(()=>prepareOrderDeletion(input),/preparación.*costo/);assert.deepEqual(input,before);});
test('precise original unit and total survive while only sale accounting total closes',()=>{const input=fixture(),line=input.sale.items[0],result=prepareOrderDeletion(input).patch['sisventas/ventas/s'];assert.equal(result.items[0].costoUnitarioCompra,line.costoUnitarioPresupuestado);assert.equal(result.items[0].costoTotalCompra,line.costoTotalPresupuestado);assert.equal(result.costoTotal,Money.amount(line.costoTotalPresupuestado));});
function fixture(){return {order:{fbKey:'O1',ventaFbKey:'s',listaMaterialesId:'L1',estado:'pendiente',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:1}]},inventoryByKey:{p:{enCompra:5,reservado:1,asignaciones:{s:{reservado:1}}}},sale:{ordenesCompraIds:['O1'],subtotal:100,items:[{productoKey:'p',qty:2,cantidadCompraReal:1,costoTotalPresupuestado:40.1234,costoUnitarioPresupuestado:20.0617,costoTotalCompra:50}]},list:{ordenesIds:['O1','O2'],estado:'comprado'}};}
test('un parche contiene stock, costos, vínculos y eliminación con originales intactos',()=>{const input=fixture(),before=structuredClone(input),result=prepareOrderDeletion(input);assert.deepEqual(input,before);assert.equal(result.patch['sisventas/inventario_operativo/p'].enCompra,4);assert.equal(result.patch['sisventas/inventario_operativo/p'].reservado,0);assert.equal(result.patch['sisventas/ventas/s'].costoTotal,40.12);assert.deepEqual(result.patch['sisventas/listas_materiales/L1'].ordenesIds,['O2']);assert.equal(result.patch['sisventas/ordenes/O1'],null);assert.equal(Object.keys(result.patch).length,4);assert.deepEqual(result.preconditions['sisventas/inventario_operativo/p'],before.inventoryByKey.p);});
test('reintento sobre misma imagen produce mismo parche sin mutar stock',()=>{const input=fixture();assert.deepEqual(prepareOrderDeletion(input),prepareOrderDeletion(input));assert.equal(input.inventoryByKey.p.enCompra,5);});
for(const kind of ['plan','pendiente','stock','asignacion','otras','costos'])test('rechazo completo por '+kind,()=>{const input=fixture();if(kind==='plan')input.order.fbKey='plan_1';if(kind==='pendiente')input.order.recepcionPendiente={};if(kind==='stock')input.inventoryByKey.p.reservado=0;if(kind==='asignacion')delete input.inventoryByKey.p.asignaciones.s;if(kind==='otras')input.sale.ordenesCompraIds.push('O2');if(kind==='costos')delete input.sale.items[0].costoTotalPresupuestado;assert.throws(()=>prepareOrderDeletion(input));});
test('cancelada desvincula sin revertir otra vez stock ni costos',()=>{const input=fixture();input.order.estado='cancelada';const result=prepareOrderDeletion(input);assert.equal(result.patch['sisventas/inventario_operativo/p'],undefined);assert.equal(result.patch['sisventas/ventas/s'].items[0].costoTotalCompra,50);});
test('destino general revierte sólo inventario y conserva precisión',()=>{const input=fixture();delete input.order.ventaFbKey;delete input.order.listaMaterialesId;input.inventoryByKey.p.general=1.125;const result=prepareOrderDeletion(input);assert.equal(result.patch['sisventas/inventario_operativo/p'].general,.125);assert.equal(result.patch['sisventas/ventas/s'],undefined);});
test('clave de inventario coincide con safeKey de Compras',()=>{const input=fixture();delete input.order.ventaFbKey;input.order.items[0].productoKey='P-/?.#';input.inventoryByKey={'P-____':{enCompra:5,general:1}};const result=prepareOrderDeletion(input);assert.equal(result.patch['sisventas/inventario_operativo/P-____'].enCompra,4);});

for(const flag of ['cancelacionPendiente','generacionPendiente'])test('unfinished '+flag+' preserves every source and pending stock',()=>{const input=fixture(),before=structuredClone(input);input.order[flag]=true;const expected=structuredClone(input);assert.throws(()=>prepareOrderDeletion(input));assert.deepEqual(input,expected);assert.deepEqual(input.inventoryByKey,before.inventoryByKey);});

const recoveryArchive={r_1700000000000_k1:{schema:1,action:'receipt',journal:{id:'r_1700000000000_k1'},recuperadoEn:1700000000001}};
test('proteger el historial de recuperación precede a materiales, stock y vínculos',()=>{
 const archiveError={code:'SV_PURCHASE_DELETE_RECOVERY_HISTORY',statusCode:409,message:/historial de recuperación.*Anulala si corresponde/};
 for(const archive of [recoveryArchive,{},[],null,undefined,false,'inválido']){
  const order={fbKey:'O1',recuperacionesCompra:archive};
  Object.defineProperty(order,'items',{get(){assert.fail('No debe consultar materiales');}});
  assert.throws(()=>prepareOrderDeletion({order}),archiveError);
 }
});
test('anular una orden recuperada conserva el archivo y el original',()=>{
 const input=fixture();input.order.recuperacionesCompra=structuredClone(recoveryArchive);
 const before=structuredClone(input),{patch}=prepareOrderDeletion({...input,preserveOrder:true});
 assert.equal(patch['sisventas/ordenes/O1'].estado,'cancelada');
 assert.deepEqual(patch['sisventas/ordenes/O1'].recuperacionesCompra,recoveryArchive);
 assert.deepEqual(input,before);
});
test('un borrador limpio se elimina y libera sólo su cantidad pendiente',()=>{
 const order={fbKey:'O1',estado:'borrador',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:0}]};
 const inventoryByKey={p:{enCompra:5,general:3,reservado:1}};
 const {patch}=prepareOrderDeletion({order,inventoryByKey});
 assert.deepEqual(patch,{'sisventas/inventario_operativo/p':{enCompra:3,general:3,reservado:1},'sisventas/ordenes/O1':null});
 assert.equal(inventoryByKey.p.enCompra,5);
});
test('una operación pendiente conserva su veto aunque exista historial',()=>{
 for(const flag of ['recepcionPendiente','cancelacionPendiente','generacionPendiente']){
  const order={...fixture().order,[flag]:true,recuperacionesCompra:recoveryArchive};
  assert.throws(()=>prepareOrderDeletion({order}),{code:'SV_PURCHASE_DELETE_BLOCKED',message:/pendiente/});
 }
});
