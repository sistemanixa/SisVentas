'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Request=require('../cotizador/purchase-commercial-request');
function fixture(){
 const item={productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10};
 const data={'sisventas/ordenes/order':{estado:'borrador',items:[item]},'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:2},'sv_sale_delete_relations/v1/coverage/revision':1};
 return{data,input:{actor:'admin',stamp:100,request:{kind:'receipt',operationId:'operation1',orderKey:'order',lines:[{index:0,expectedItem:structuredClone(item),quantity:1,unitCost:12,provider:'Provider',providerKey:'provider'}]},read:async path=>structuredClone(data[path]??null)}};
}
test('receipt request reads only exact original dependencies and derives stock/order leaves without accepting a client patch',async()=>{
 const f=fixture(),before=structuredClone(f.data);f.input.request.patch={'sisventas/ventas/foreign/total':0};
 const result=await Request.plan(f.input);assert.deepEqual(f.data,before);assert.deepEqual(result.dependencies,['sisventas/ordenes/order','sisventas/inventario_operativo/product']);
 const stock=result.records.find(r=>r.path==='sisventas/inventario_operativo/product');assert.equal(stock.after.general,1);assert.equal(stock.after.enCompra,1);assert.equal(result.targets.some(t=>t.path.includes('foreign')),false);
});
test('missing references and mismatched embedded identity are rejected rather than redirecting the purchase',async()=>{
 for(const mutate of [f=>f.data['sisventas/ordenes/order'].fbKey='foreign',f=>f.data['sisventas/ordenes/order'].ventaId='V1',f=>f.data['sisventas/ordenes/order'].ventaFbKey='missing',f=>f.data['sisventas/ordenes/order'].listaMaterialesId='missing']){
  const f=fixture();mutate(f);await assert.rejects(()=>Request.plan(f.input));
 }
});
test('split dependencies cannot be silently consumed as ordinary list data',async()=>{
 const f=fixture();f.data['sisventas/ordenes/order'].listaMaterialesId='list';f.data['sisventas/listas_materiales/list']={splitBase:{jointKey:'joint'}};await assert.rejects(()=>Request.plan(f.input));
});
test('full draft deletion reuses canonical reversal and returns every affected original dependency',async()=>{
 const f=fixture();f.input.request={kind:'order-delete',operationId:'operation1',orderKey:'order'};
 const result=await Request.plan(f.input),stock=result.records.find(r=>r.path.includes('inventario_operativo'));
 assert.equal(stock.after.enCompra,0);assert.equal(result.records.find(r=>r.path==='sisventas/ordenes/order').after,null);assert.ok(result.targets.some(t=>t.path==='sisventas/ordenes/order/estado'&&t.present===false));
});

test('last receipt completes only a fully queried list; another pending order keeps it open',async()=>{
 for(const remaining of ['borrador','recibida','cancelada']){const f=fixture();const order=f.data['sisventas/ordenes/order'];order.listaMaterialesId='list';f.data['sisventas/listas_materiales/list']={estado:'ordenada'};f.input.request.lines[0].quantity=2;f.input.query=async(path,field,value)=>{assert.deepEqual([path,field,value],['sisventas/ordenes','listaMaterialesId','list']);return{order:structuredClone(order),other:{estado:remaining,listaMaterialesId:'list'}};};const result=await Request.plan(f.input),list=result.records.find(r=>r.path==='sisventas/listas_materiales/list');assert.equal(!!list,remaining!=='borrador');if(list){assert.equal(list.after.estado,'recibida');assert.equal(list.after.recibidaEn,100);}assert.ok(result.dependencies.includes('sv_sale_delete_relations/v1/coverage/revision'));}
 const f=fixture();f.data['sisventas/ordenes/order'].listaMaterialesId='list';f.data['sisventas/listas_materiales/list']={estado:'ordenada'};f.input.request.lines[0].quantity=2;f.input.query=async()=>({});await assert.rejects(()=>Request.plan(f.input));
});
