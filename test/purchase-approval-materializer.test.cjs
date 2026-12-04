'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Graph=require('../cotizador/sale-delete-target-index'),Operational=require('../js/core/operational-read-model'),Model=require('../cotizador/purchase-approval-materializer'),Receipt=require('../cotizador/purchase-receipt-plan');
function put(state,path,value){const parts=path.split('/');let node=state;for(const part of parts.slice(0,-1))node=node[part]||(node[part]={});node[parts.at(-1)]=structuredClone(value);}
async function fixture(){
 const state={},rawOrder={estado:'borrador',items:[{codigo:'P1',productoKey:'product',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10}]},rawStock={general:0,reservado:0,enCompra:2};
 for(const [path,value]of [['sisventas/ordenes/order',rawOrder],['sisventas/inventario_operativo/product',rawStock]])for(const [p,v]of Object.entries(Operational.plan(path,null,value,'seed-operation')))put(state,p,v);
 const read=async path=>structuredClone(path.split('/').reduce((v,k)=>v?.[k],state)??null),order=await read('sisventas/ordenes/order'),stock=await read('sisventas/inventario_operativo/product');
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(path=>[path,path==='sisventas/ordenes'?{order}:null])),{generation:'fixture-generation'});for(const [p,v]of Object.entries(graph.patch))put(state,p,v);put(state,'sv_operational_read_config',{schema:1,ready:true});
 const after=Receipt.plan({operationId:'operation1',orderKey:'order',order,inventory:{product:stock},lines:[{index:0,expectedItem:order.items[0],quantity:1,unitCost:12,provider:'Provider',providerKey:'provider'}],stamp:100,actor:'admin'});
 return{state,read,input:{operationId:'operation1',actorUid:'admin',authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:'purchase-receipt',stamp:100,read,records:[{path:'sisventas/ordenes/order',before:order,after:after.order},{path:'sisventas/inventario_operativo/product',before:stock,after:after.inventory.product}]}};
}
test('materializer derives canonical original/summary revisions and exact inventory preconditions from privileged originals',async()=>{
 const f=await fixture(),before=structuredClone(f.state),result=await Model.prepare(f.input);assert.deepEqual(f.state,before);
 const {approval}=result,patch=require('../cotizador/commercial-models/purchase-approved-wire.v1').buildPatch(approval);assert.equal(patch['sisventas/inventario_operativo/product/_svReadRevision'],2);assert.equal(patch['sisventas/compras_resumen/inventario_operativo/product/_svReadRevision'],2);assert.equal(patch['sisventas/inventario_operativo/product/general'],1);
 assert.ok(approval.preconditions.some(c=>c.path==='sisventas/inventario_operativo/product/enCompra'&&c.value===2));assert.ok(approval.preconditions.some(c=>c.path==='sisventas/inventario_operativo/product/operaciones/operation1'&&c.present===false));assert.equal(Object.hasOwn(approval,'originals'),false);assert.ok(result.privateSource.originals.some(row=>row.path==='sisventas/ordenes/order'));
});
test('a stale original or missing/mismatched summary cannot produce an approval',async()=>{
 for(const mutate of [f=>put(f.state,'sisventas/ordenes/order/estado','cancelada'),f=>put(f.state,'sisventas/compras_resumen/inventario_operativo/product/general',99),f=>put(f.state,'sv_sale_delete_relations/config/ready',false)]){const f=await fixture();mutate(f);await assert.rejects(()=>Model.prepare(f.input));}
});
