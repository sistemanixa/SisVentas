'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {prepare,verify}=require('../cotizador/purchase-receipt-identity-v4');
const models=require('../js/core/purchase-order-models.v1').create();
const review={code:'SV_OC_RECEIPT_IDENTITY_REVIEW'};
async function sample(orderKey='one',operationId='shared',sku='product'){
 const item={productoKey:sku,codigo:sku,cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:7};
 const order={estado:'borrador',items:[item]},inventory={[sku]:{general:10,enCompra:1,stockFlowRevision:1}};
 const next=await models.plan('receipt',{operationId,orderKey,actor:'actor',order,inventory,stamp:200,
  lines:[{index:0,quantity:1,unitCost:12,provider:'Proveedor',providerKey:'provider',expectedItem:structuredClone(item)}]});
 const p='sisventas/ordenes/'+orderKey,s='sisventas/inventario_operativo/'+sku;
 return {plan:{operationId,preconditions:{[p]:order,[s]:inventory[sku]},patch:{[p]:next.order,[s]:next.inventory[sku]}},orderKey,actorUid:'actor',stamp:200,previous:null};
}
test('Joint ligado real produce los datos antes de commit; huella coincide con el adaptador',async()=>{
 const x=await fixture({received:false,partialTrial:true}),{tree,f}=x;
 let bound;
 f.between(plan=>{bound=prepare({plan,orderKey:'order',actorUid:'actor',stamp:200,previous:null});});
 const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint');
 let pending;
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create(),databaseId:'fixture',pendingStorage:{
  getItem:()=>pending??null,setItem:(k,v)=>{pending=v;},removeItem:()=>{a.equal(JSON.parse(pending).eventHash,bound.value.eventHash);pending=null;}
 }});
 const h=await adapter.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,provider:'Proveedor',providerKey:'provider',expectedItem:structuredClone(tree.sisventas.ordenes.order.items[0])}]});
 a.equal((await adapter.commit(h)).status,'committed');
 a.equal(verify({orderKey:'order',order:tree.sisventas.ordenes.order,operationId:bound.operationId,record:bound.value}),true);
 a.equal(f.writes,1);
});
test('mismo ID en dos OC: aun con sello y contenido idénticos cambia la vinculación',async()=>{
 const x=await sample(),y=await sample('two'),r=prepare(x),s=prepare(y);
 a.equal(r.value.eventHash,s.value.eventHash);a.notEqual(r.value.bindingHash,s.value.bindingHash);
 a.throws(()=>verify({orderKey:'two',order:y.plan.patch['sisventas/ordenes/two'],operationId:'shared',record:r.value}),review);
 for(const input of [x,y,await sample('two','shared','other')])a.throws(()=>prepare({...input,previous:r.value}),review);
 a.notEqual(prepare(await sample('two','different')).operationId,r.operationId);
});
test('actor distinto, marca previa, lectura faltante y duplicado local requieren revisión',async()=>{
 const x=await sample();
 for(const changes of [{actorUid:'other'},{previous:undefined},{stamp:201}])a.throws(()=>prepare({...x,...changes}),review);
 const y=structuredClone(x);y.plan.preconditions['sisventas/inventario_operativo/product'].operaciones={shared:200};a.throws(()=>prepare(y),review);
 const receipts=x.plan.patch['sisventas/ordenes/one'].recepciones;receipts.push(structuredClone(receipts[0]));a.throws(()=>prepare(x),review);
});
test('al consultar se enlazan actor, SKU y comprobante intacto, no el costo conciliado posterior',async()=>{
 const x=await sample(),record=prepare(x).value,order=x.plan.patch['sisventas/ordenes/one'];
 function verifyOrder(value){return verify({orderKey:'one',operationId:'shared',order:value,record});}
 order.items[0].costoUnitarioReal=15;a.equal(verifyOrder(order),true);
 for(const change of [o=>o.items[0].productoKey='other',o=>o.recepciones[0].usuario='other',o=>o.recepciones[0].items[0].cantidad=2,o=>o.recepciones[0].items[0].costoUnitarioReal=15]){
  const v=structuredClone(order);change(v);a.throws(()=>verifyOrder(v),review);
 }
});
