'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Receipt=require('../cotizador/purchase-receipt-plan');
const Identity=require('../cotizador/purchase-receipt-identity-v4');
const Reconcile=require('../cotizador/purchase-reconciliation-plan');
const {plan}=require('../cotizador/purchase-receipt-cost-reversal-v4');
const review={code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409};
function fixture({keys=['A'],qty=2}={}){
 const sale={id:'V1',ordenesCompraIds:keys,total:100,subtotal:100,iva:0,pagos:[{monto:35}],comisionTotal:8,
  items:[{productoKey:'sku',qty,punit:50,sub:100,costoUnitarioCompra:7,costoUnitarioPresupuestado:7,costoTotalPresupuestado:7*qty,costoTotalCompra:7*qty}],costoTotal:7*qty};
 const orders=Object.fromEntries(keys.map(id=>[id,{ventaFbKey:'sale',ventaId:'V1',estado:'borrador',items:[
  {productoKey:'sku',sourceLine:0,sourceSaleQty:qty,sourceOriginalUnit:7,cantidadOrdenada:qty,cantidadRecibida:0,costoUnitario:7,costoUnitarioPresupuestado:7}]}]));
 return {kind:'incorrect-entry',orderKey:'A',actor:'operator',saleKey:'sale',orders,sale,origins:{},stamp:500};
}
function receive(f,id,quantity,unitCost,index=0){
 const order=f.orders[id],operationId='r'+Object.keys(f.origins).length,stamp=100+Object.keys(f.origins).length;
 const actor='buyer',sku=order.items[index].productoKey,path='sisventas/ordenes/'+id,stock='sisventas/inventario_operativo/'+sku;
 const inventory={[sku]:{general:10,enCompra:10,stockFlowRevision:1}};
 const result=Receipt.plan({operationId,orderKey:id,order,sale:f.sale,actor,stamp,inventory,
  lines:[{index,quantity,unitCost,providerKey:'p'+id,provider:'Proveedor '+id,expectedItem:structuredClone(order.items[index])}]});
 const slot=Identity.prepare({plan:{operationId,preconditions:{[path]:order,[stock]:inventory[sku]},patch:{[path]:result.order,[stock]:result.inventory[sku]}},
  orderKey:id,actorUid:actor,stamp,previous:null});
 f.origins[operationId]=slot.value;f.orders[id]=result.order;f.sale=result.sale;
 return f;
}
test('alta real 14 → 24 → 14 conserva originales, venta, comisión y cobro',()=>{
 const f=receive(fixture(),'A',2,12),old=structuredClone(f);
 assert.equal(f.sale.costoTotal,24);
 const {sale,lines}=plan(f);assert.deepEqual(f,old);
 assert.equal(sale.costoTotal,14);assert.equal(sale.margenPct,86);assert.equal(sale.compraEstado,'preparacion');
 assert.equal(sale.items[0].costoUnitarioCompra,7);assert.equal(lines[0].margin,86);
 assert.equal(sale.recepcionesAplicadas,undefined);assert.equal(sale.items[0].proveedorCompraReal,undefined);
 for(const name of ['ordenesCompraIds','pagos','total','comisionTotal'])assert.deepEqual(sale[name],old.sale[name]);
});
test('parcial y otra orden abierta sin ingresos: ordenada',()=>{
 const f=receive(fixture({keys:['A','B']}),'A',1,9);
 assert.equal(f.sale.costoTotal,16);const r=plan(f);assert.equal(r.sale.costoTotal,14);assert.equal(r.sale.compraEstado,'ordenada');
});
for(const target of ['A','B'])test('dos OC de una venta, eliminar sólo aporte '+target,()=>{
 const f=fixture({keys:['A','B']});
 for(const order of Object.values(f.orders))order.items[0].cantidadOrdenada=1;
 receive(f,'A',1,9);receive(f,'B',1,12);f.orderKey=target;
 const {sale,lines}=plan(f),a=target==='A';
 assert.equal(f.sale.costoTotal,21);assert.equal(sale.costoTotal,a?19:16);
 assert.equal(sale.items[0].cantidadCompraReal,1);assert.equal(sale.items[0].costoRealCompraAcumulado,a?12:9);
 assert.equal(sale.items[0].proveedorCompraRealKey,a?'pB':'pA');
 assert.deepEqual(sale.recepcionesAplicadas,a?{r1:101}:{r0:100});
 assert.equal(lines[0].uncovered,1);assert.equal(sale.compraEstado,'recepcion_parcial');
});
test('dos ingresos de una OC y otro vigente, costo fraccionario',()=>{
 const f=fixture({keys:['A','B']});
 receive(f,'A',0.5,9);receive(f,'B',1,10.25);receive(f,'A',0.5,12);
 const r=plan(f);assert.equal(r.sale.costoTotal,17.25);assert.equal(r.lines[0].received,1);
 assert.deepEqual(r.sale.recepcionesAplicadas,{r1:101});
});
test('dos filas conservan costo y proveedor del renglón ajeno',()=>{
 const f=fixture({keys:['A','B']});
 f.sale.items.push({...f.sale.items[0],productoKey:'other'});
 Object.assign(f.orders.B.items[0],{productoKey:'other',sourceLine:1});
 receive(f,'B',2,9);receive(f,'A',2,12);
 const r=plan(f);assert.equal(r.sale.costoTotal,32);assert.equal(r.sale.margenPct,68);
 assert.deepEqual(r.sale.items[1],f.sale.items[1]);assert.equal(r.lines.length,1);
});
test('componente de stock presupuestado se conserva',()=>{
 const f=fixture();f.sale.items[0].preparacionCompra={cantidadStock:1,cantidadComprar:1,costoStockUnitario:6,costoCompraUnitario:8};
 receive(f,'A',1,12);assert.equal(f.sale.costoTotal,18);assert.equal(plan(f).sale.costoTotal,14);
});
test('conciliación posterior genuina deja intacta la venta',()=>{
 const f=receive(fixture(),'A',2,12);
 const change=Reconcile.plan({operationId:'later',orderKey:'A',order:f.orders.A,sale:f.sale,stamp:300,actor:'operator',
   changes:[{index:0,unitCost:11,provider:'Otro',providerKey:'new'}]});
 f.sale=change.sale;f.orders.A=change.order;const old=structuredClone(f);
 assert.throws(()=>plan(f),review);assert.deepEqual(f,old);
});
for(const [name,mutate] of Object.entries({
 proveedor:f=>{f.sale.items[0].proveedorCompraRealKey='otro';},
 recibo:f=>{f.orders.A.recepciones[0].items[0].cantidad=1;},
 duplicado:f=>{f.sale.ordenesCompraIds.push('A');},
 sinPresupuesto:f=>{delete f.sale.items[0].costoTotalPresupuestado;},
 ajeno:f=>{f.orders.A.ventaFbKey='other';},
 parcial:f=>{f.sale.ordenesCompraIds.push('B');},
 origen:f=>{delete f.origins.r0;},
 aplicado:f=>{f.sale.recepcionesAplicadas.r0++;},
 devuelto:f=>{f.kind='supplier-return';},
 saldo:f=>{f.sale.costoTotal++;},
 previo:f=>{f.origins.r0={...f.origins.r0,reversedBy:'old'};},
 fila:f=>{f.sale.items.push({...f.sale.items[0]});delete f.orders.A.items[0].sourceLine;}
}))test('revisión sin mutar por '+name,()=>{
 const f=receive(fixture(),'A',2,12);mutate(f);const old=structuredClone(f);
 assert.throws(()=>plan(f),review);assert.deepEqual(f,old);
});
test('origen y venta reales del adaptador Joint parcial en memoria',async()=>{
 const {tree}=await require('./helpers/v4-oc-annul-ui.fixture.cjs').fixture({partialTrial:true});
 const f={kind:'incorrect-entry',orderKey:'order',saleKey:'sale',sale:tree.sisventas.ventas.sale,
  orders:tree.sisventas.ordenes,origins:tree.sv_purchase_receipt_origins.v1,actor:'actor',stamp:300};
 const before=structuredClone(tree);
 const {sale}=plan(f);
 assert.equal(f.sale.costoTotal,16);assert.equal(sale.costoTotal,14);assert.equal(sale.margenPct,86);
 assert.deepEqual(before,tree);
});
test('dos anulaciones secuenciales conservan referencias de las dos OC',()=>{
 const f=fixture({keys:['A','B']});
 for(const order of Object.values(f.orders))order.items[0].cantidadOrdenada=1;
 receive(f,'A',1,9);receive(f,'B',1,12);
 f.sale=plan(f).sale;
 Object.assign(f.orders.A,{estado:'cancelada',anulada:true});
 delete f.origins.r0;
 f.orderKey='B';
 const {sale}=plan(f);
 assert.equal(sale.compraEstado,'preparacion');assert.equal(sale.costoTotal,14);
 assert.deepEqual(sale.ordenesCompraIds,['A','B']);
});
for(const [name,change] of Object.entries({
 historico:f=>f.sale.items[0].comisionCostoHistoricoPendiente=true,
 costoPosterior:f=>f.orders.A.items[0].ultimoCostoReal=99,
 totalDivergente:f=>f.orders.A.totalRealRecibido=0,
 identidad:f=>f.sale.items[0].productoFbKey='other',
 cerrada:f=>f.sale.compraEstado='cerrada'
}))test('revisar '+name,()=>{
 const f=receive(fixture(),'A',2,12);change(f);assert.throws(()=>plan(f),review);
});
for(const [name,mutate] of Object.entries({
 'otra venta técnica':f=>f.sale.fbKey='otra',
 'otra OC técnica':f=>f.orders.A.fbKey='B',
 'alias venta contradictorio':f=>f.orders.A.ventaKey='otra',
 'prefijo de línea ajeno':f=>f.orders.A.items[0].sourceLine='otra:0',
 'sin posición de origen':f=>delete f.orders.A.items[0].sourceLine,
 'sin cantidad original':f=>delete f.orders.A.items[0].sourceSaleQty,
 'sin precio original':f=>delete f.orders.A.items[0].sourceOriginalUnit,
 'código discrepante con clave conservada':f=>{f.sale.items[0].cod='P';f.orders.A.items[0].codigo='Q';},
 'cambio de posición con otro renglón del mismo SKU':f=>{
  const second={...f.sale.items[0],costoTotalCompra:14,costoUnitarioCompra:7};
  delete second.cantidadCompraReal;delete second.costoRealCompraAcumulado;
  f.sale.items.unshift(second);f.sale.costoTotal=38;f.sale.margenPct=62;
  f.orders.A.items[0].sourceLine=1;
 }
}))test('identidad v1 no basta ante '+name,()=>{
 const f=receive(fixture(),'A',2,12);mutate(f);
 assert.equal(Identity.verify({orderKey:'A',order:f.orders.A,operationId:'r0',record:f.origins.r0}),true);
 const before=structuredClone(f);assert.throws(()=>plan(f),review);assert.deepEqual(f,before);
});
test('posición con prefijo técnico de la propia venta y original completo',()=>{
 const f=fixture();f.orders.A.items[0].sourceLine='sale:0';
 receive(f,'A',2,12);
 assert.equal(plan(f).sale.costoTotal,14);
});
test('dos renglones del mismo producto sin prueba histórica independiente exigen revisión',()=>{
 const f=fixture();f.sale.items.push(structuredClone(f.sale.items[0]));
 receive(f,'A',2,12);
 assert.throws(()=>plan(f),review);
});
