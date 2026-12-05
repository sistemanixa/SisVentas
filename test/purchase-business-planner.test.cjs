'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Model=require('../cotizador/purchase-business-planner');
test('manual unique-number rejects insertion between query snapshot and coverage pin',async()=>{
 const F=require('../cotizador/sale-financial-dependencies-model'),Graph=require('../cotizador/sale-delete-target-index'),p=Graph.ROOT+'/coverage/revision';let revision=8;
 const data={'sisventas/proveedores/provider':{activo:true,nombre:'Provider'},'sisventas/productos/product':{codigo:'P1',nombre:'Ficticio',activo:true},'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:0}};
 const input={request:{schema:1,operationId:'unique_race_op',kind:'manual-order',input:{expectedHash:F.sourceDigest(null),providerKey:'provider',number:'OC-10001',date:'2026-12-05',items:[{productKey:'product',quantity:2,unitCost:12}]}},actor:'admin',stamp:100,read:async path=>path===p?revision:structuredClone(data[path]??null),query:async()=>{revision++;return{};}};
 await assert.rejects(()=>Model.plan(input),{code:'SV_PURCHASE_BUSINESS_REVIEW'});
});
test('new manual numbers are checked by an indexed equality query and pinned to Graph coverage',async()=>{
 const F=require('../cotizador/sale-financial-dependencies-model'),Graph=require('../cotizador/sale-delete-target-index'),data={'sisventas/proveedores/provider':{activo:true,nombre:'Provider'},'sisventas/productos/product':{codigo:'P1',nombre:'Producto ficticio',activo:true},'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:0},[Graph.ROOT+'/coverage/revision']:8},queries=[];
 const input={request:{schema:1,operationId:'manual_unique_number_1',kind:'manual-order',input:{expectedHash:F.sourceDigest(null),providerKey:'provider',number:'OC-10001',date:'2026-12-05',items:[{productKey:'product',quantity:2,unitCost:12}]}},actor:'admin',stamp:100,read:async p=>structuredClone(data[p]??null),query:async(...args)=>{queries.push(args);return{};}};
 const result=await Model.plan(input);assert.deepEqual(queries,[['sisventas/ordenes','numero','OC-10001']]);assert.ok(result.preconditions.some(c=>c.path===Graph.ROOT+'/coverage/revision'&&c.value===8));assert.equal(result.records.length,2);await assert.rejects(()=>Model.plan({...input,query:async()=>({existing:{numero:'OC-10001'}})}),{code:'SV_PURCHASE_BUSINESS_REVIEW'});
});
test('multiple receipt rows share identical provider preconditions but reject conflicting snapshots',async()=>{
 const F=require('../cotizador/sale-financial-dependencies-model'),order={estado:'borrador',items:[0,1].map(i=>({productoKey:'product'+i,codigo:'P'+i,cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:10}))},data={'sisventas/ordenes/order':order,'sisventas/proveedores/provider':{activo:true,nombre:'Provider'},'sv_purchase_protocol/config':{schema:1,ready:true,approvalSchema:2}};
 for(let i=0;i<2;i++)data['sisventas/inventario_operativo/product'+i]={general:0,reservado:0,enCompra:1};
 const input={request:{schema:1,operationId:'receipt_shared_provider',kind:'receipt',input:{orderKey:'order',expectedHash:F.sourceDigest(order),lines:[0,1].map(index=>({index,quantity:1,unitCost:12,providerKey:'provider'}))}},actor:'admin',stamp:100,read:async p=>structuredClone(data[p]??null)};
 const result=await Model.plan(input);assert.equal(result.records.length,3);assert.equal(result.preconditions.length,2);assert.equal(new Set(result.preconditions.map(r=>r.path)).size,2);
 let reads=0;await assert.rejects(()=>Model.plan({...input,read:async p=>p==='sisventas/proveedores/provider'?{activo:true,nombre:++reads===1?'First':'Changed'}:structuredClone(data[p]??null)}),{code:'SV_PURCHASE_BUSINESS_REVIEW'});
});
function fixture(kind='apply-costs'){
 const list={numero:'LM1',estado:'preparacion',ventaFbKey:'sale',ventaId:'V1',items:[{productoKey:'product',codigo:'P1',linea:0,proveedorKey:'provider',cantidadNecesaria:2,incluir:true}],simuladorParaguay:{version:6,complete:true,chosen:'remote',parameters:{usd:1000},result:{remoteAllocation:[100]},rows:[{key:'product|0|provider',sourceLine:0,code:'P1',productKey:'product',provider:'Provider',providerKey:'provider',method:'exterior',needed:2,existing:1,qty:1,requestedQty:1,include:true,agreed:2,usd:2,unitCostARS:2100}],extras:[]}};
 const data={'sisventas/listas_materiales/list':list,'sisventas/ventas/sale':{total:121,subtotal:100,iva:21,responsableUid:'original',items:[{cod:'P1',qty:2,punit:50,sub:100,costoTotalCompra:20}]},'sisventas/proveedores/provider':{activo:true,nombre:'Provider'},'sisventas/inventario_operativo/product':{general:1,reservado:0,enCompra:0}};
 return{data,input:{request:{schema:1,operationId:'operation1',kind,input:{listKey:'list',expectedHash:require('../cotizador/sale-financial-dependencies-model').sourceDigest(list)}},actor:'admin',stamp:1796414400000,read:async path=>structuredClone(data[path]??null)}};
}
test('typed apply request derives costs only from persisted preparation and captures provider CAS',async()=>{
 const f=fixture(),before=structuredClone(f.data),result=await Model.plan(f.input);assert.deepEqual(f.data,before);assert.equal(result.purpose,'purchase-costs');assert.equal(result.records.find(r=>r.path==='sisventas/ventas/sale').after.costoTotal,2110);assert.equal(result.records.find(r=>r.path==='sisventas/ventas/sale').after.total,121);assert.ok(result.preconditions.some(c=>c.path==='sisventas/proveedores/provider/activo'&&c.value===true));
});
test('typed confirmation collects exact source records, no arbitrary patch supplied by requester',async()=>{
 const f=fixture('confirm');f.input.request.input.patch={'sisventas/ventas/sale/total':0};const result=await Model.plan(f.input);assert.equal(result.purpose,'purchase-order');const sale=result.records.find(r=>r.path==='sisventas/ventas/sale');assert.equal(sale.after.total,121);assert.deepEqual(sale.after.ordenesCompraIds,['plan_list_provider_venta']);assert.equal(result.records.find(r=>r.path==='sisventas/inventario_operativo/product').after.general,0);
});
test('inactive provider, dangling original or unresolved split never becomes an approval plan',async()=>{
 for(const mutate of [f=>f.data['sisventas/proveedores/provider'].activo=false,f=>delete f.data['sisventas/ventas/sale'],f=>f.data['sisventas/listas_materiales/list'].splitBase={jointKey:'joint'}]){const f=fixture();mutate(f);await assert.rejects(()=>Model.plan(f.input));}
});
test('a request cannot silently follow a list edited after the user prepared it',async()=>{const f=fixture();f.data['sisventas/listas_materiales/list'].simuladorParaguay.rows[0].agreed=99;await assert.rejects(()=>Model.plan(f.input));});

test('receipt intent names only indices and amounts; provider and original row come from authoritative fresh records',async()=>{
 const item={productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10};const order={estado:'borrador',items:[item]},F=require('../cotizador/sale-financial-dependencies-model'),data={'sisventas/ordenes/order':order,'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:2},'sisventas/proveedores/provider':{activo:true,nombre:'Real provider'}};
 const result=await Model.plan({request:{schema:1,operationId:'operation1',kind:'receipt',input:{orderKey:'order',expectedHash:F.sourceDigest(order),lines:[{index:0,quantity:1,unitCost:12,providerKey:'provider',provider:'Forged',expectedItem:{codigo:'foreign'}}]}},read:async p=>structuredClone(data[p]??null),actor:'admin',stamp:100});assert.equal(result.records.find(r=>r.path==='sisventas/ordenes/order').after.items[0].proveedorFinal,'Real provider');assert.ok(result.preconditions.some(c=>c.path==='sisventas/proveedores/provider/nombre'&&c.value==='Real provider'));
});

test('read failures remain retryable rather than producing a terminal business rejection',async()=>{const f=fixture();f.input.read=async()=>{throw Error('fictitious connection closed');};await assert.rejects(()=>Model.plan(f.input),{code:'SV_PURCHASE_READ_FAILED',statusCode:503});});
