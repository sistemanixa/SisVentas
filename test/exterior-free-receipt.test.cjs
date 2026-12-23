'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Quote=require('../js/core/purchase-exterior-close-money.v1');
const Plan=require('../js/core/purchase-exterior-close-plan.v1');
const Money=require('../js/core/commercial-money.v1');
function setup(count=1,{withStock=true,payment='USD'}={}){
 const base={listKey:'list',operationId:'operation_exterior',expectedDraftRevision:2,actorUid:'demo',stamp:100,date:'2026-12-05'};
 const parameters={payment,usd:'1621.25',remoteTotalARS:'80115.27',extraLogisticsUSD:withStock?'12.50':'0'};
 if(payment==='USDT')Object.assign(parameters,{usdt:'1580.21',usdtPerUsd:'1.005',fee:'1.25',balance:'27.25',historic:'1420.40',valuation:'historic'});
 const rows=[],items=[],saleItems=[],inventory={};
 for(let index=0;index<count;index++){
  const productKey='P'+index;rows.push({productKey,code:productKey,sourceLine:index,method:'exterior',providerKey:'provider',provider:'Proveedor',needed:3,existing:1,qty:2,agreed:'23.75'});
  items.push({linea:index,productoKey:productKey,codigo:productKey,cantidadNecesaria:3,descripcion:'Producto '+index});
  saleItems.push({productoKey:productKey,cod:productKey,qty:3,punit:910,sub:2730,costoUnitarioPresupuestado:157.25,costoTotalPresupuestado:471.75});
  inventory[productKey]={general:2,reservado:4,consumido:1,enCompra:3,asignaciones:{sale_ajena:{reservado:4,consumido:1,liberado:0}},operaciones:{pasada:50}};
 }
 const extras=withStock?[{productKey:'PX',code:'PX',description:'Extra',qty:2,agreed:'36.32',method:'exterior',providerKey:'provider',provider:'Proveedor'}]:[];
 if(withStock)inventory.PX=null;
 const simulator={version:6,chosen:'remote',complete:true,rows,extras,parameters};
 const list={fbKey:'list',estado:'preparacion',origen:'venta',ventaFbKey:'sale',items};
 const draft={schema:1,flow:'exterior-direct',status:'draft',revision:2,operationId:'draft-id',simulator};
 const sale={id:'V1',cliente:'Ficticio',items:saleItems,total:count*2730,subtotal:count*2730,descuento:0,iva:0,pagos:[{id:'keep'}],comisionados:['x']};
 const orders=Object.fromEntries(Plan.orderKeysFor({...base,list,simulator}).map(id=>[id,null]));
 return {...base,list,draft,simulator,sales:{sale},providers:{provider:{activo:true,nombre:'Proveedor'}},inventory,orders};
}
test('Exterior V3: ingresar 30 y 15 sin afectar reservas, ventas ni cantidades restantes',()=>{
 const f=setup(2,{withStock:false});
 for(const [i,needed,received,before] of [[0,31,30,1],[1,34,15,0]]){
   Object.assign(f.simulator.rows[i],{needed,existing:0,qty:received});
   f.list.items[i].cantidadNecesaria=needed;
   Object.assign(f.sales.sale.items[i],{qty:needed,sub:needed*910,costoTotalPresupuestado:needed*157.25});
   f.inventory['P'+i].general=before;
 }
 f.sales.sale.total=f.sales.sale.subtotal=65*910;
 const result=Plan.plan(f),after=path=>result.records.find(r=>r.path==='sisventas/'+path).after;
 for(const [i,qty] of [[0,31],[1,15]]){
   const inv=after('inventario_operativo/P'+i);
   assert.equal(inv.general,qty);
   for(const k of ['reservado','enCompra','asignaciones','consumido'])assert.deepEqual(inv[k],f.inventory['P'+i][k]);
 }
 assert.deepEqual(after('ventas/sale').items.map(i=>i.qty),[31,34]);
 assert.deepEqual(after('ventas/sale').items.map(i=>i.cantidadCompraReal),[30,15]);
 assert.equal(after('ventas/sale').total,f.sales.sale.total);
 assert.throws(()=>Plan.plan({...f,inventory:{...f.inventory,P0:after('inventario_operativo/P0')}}));
});
