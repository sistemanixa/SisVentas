'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Plan=require('../js/core/purchase-exterior-close-plan.v1');
const ServerPlan=require('../cotizador/commercial-models/purchase-exterior-close-plan.v1');
// Mismos datos de compra que purchase-exterior-close-model, con saldo único ya conciliado.
function purchase(count=1,{withStock=true,payment='USD'}={}){
 const base={listKey:'list',operationId:'operation_exterior',expectedDraftRevision:2,actorUid:'demo',stamp:100,date:'2026-12-05'};
 const parameters={payment,usd:'1621.25',remoteTotalARS:'80115.27',extraLogisticsUSD:withStock?'12.50':'0'};
 if(payment==='USDT')Object.assign(parameters,{usdt:'1580.21',usdtPerUsd:'1.005',fee:'1.25',balance:'27.25',historic:'1420.40',valuation:'historic'});
 const rows=[],items=[],saleItems=[],inventory={};
 for(let index=0;index<count;index++){
  const productKey='P'+index;rows.push({productKey,code:productKey,sourceLine:index,method:'exterior',providerKey:'provider',provider:'Proveedor',needed:3,existing:1,qty:2,agreed:'23.75'});
  items.push({linea:index,productoKey:productKey,codigo:productKey,cantidadNecesaria:3,descripcion:'Producto '+index});
  saleItems.push({productoKey:productKey,cod:productKey,qty:3,punit:910,sub:2730,costoUnitarioPresupuestado:157.25,costoTotalPresupuestado:471.75});
  inventory[productKey]={general:2,enCompra:3,stockFlowRevision:3,operaciones:{pasada:50}};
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
for(const count of [1,61])test('cierre exterior con saldo único y '+count+' SKU',()=>{
 const input=purchase(count,{withStock:count===1});
 const initial=structuredClone(input);
 const result=Plan.plan(input);
 assert.deepEqual(ServerPlan.plan(structuredClone(initial)),result);
 const after=path=>result.records.find(r=>r.path===path).after;
 assert.deepEqual(input,initial);
 for(const [sku,before] of Object.entries(initial.inventory)){
  const row=after('sisventas/inventario_operativo/'+sku);
  assert.equal(row.general,(before?.general??0)+2);
  assert.equal(row.stockFlowRevision,(before?.stockFlowRevision??0)+1);
  if(before)assert.equal(row.enCompra,before.enCompra);
  for(const field of ['reservado','asignaciones','consumido','rendicionesOT'])assert.ok(!Object.hasOwn(row,field));
 }
 const sale=after('sisventas/ventas/sale');
 assert.deepEqual(sale.pagos,initial.sales.sale.pagos);
 assert.deepEqual(sale.comisionados,initial.sales.sale.comisionados);
 assert.equal(sale.total,initial.sales.sale.total);
 assert.deepEqual(sale.items.map(x=>x.punit),initial.sales.sale.items.map(x=>x.punit));
 if(count===61)assert.equal(result.records.length,64);
});
test('el cierre rechaza inventario sin conciliar o sin revisión',()=>{
 for(const field of ['reservado','consumido','asignaciones','rendicionesOT','sinRevision']){
  const input=purchase();
  if(field==='sinRevision')delete input.inventory.P0.stockFlowRevision;
  else input.inventory.P0[field]=field==='reservado'||field==='consumido'?1:{};
  for(const model of [Plan,ServerPlan])assert.throws(()=>model.plan(input),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
 }
});
