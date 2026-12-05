'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Business=require('../cotizador/purchase-business-planner'),F=require('../cotizador/sale-financial-dependencies-model'),Graph=require('../cotizador/sale-delete-target-index');
function fixture(kind){
 const sale={total:121,subtotal:100,iva:21,responsableUid:'owner',items:[{cod:'P1',qty:2,punit:50,sub:100,costoTotalCompra:20}]};
 const child={ventaFbKey:'sale',compraConjuntaId:'list',items:[]};
 const list={origen:'conjunta',estado:'preparacion',sources:[{listId:'child',ventaFbKey:'sale'}],simuladorParaguay:{version:6,complete:true,parameters:{usd:1000},rows:[{sourceListId:'child',sourceLine:0,code:'P1',needed:2,existing:1,requestedQty:1,qty:1,method:'exterior',providerKey:'provider',provider:'Provider',agreed:2,unitCostARS:2100}],extras:[]}};
 const order={estado:'borrador',ventaFbKey:'sale',listaMaterialesId:'list',items:[{productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10}]};
 const data={'sisventas/ventas/sale':sale,'sisventas/listas_materiales/list':list,'sisventas/listas_materiales/child':child,'sisventas/ordenes/order':order,'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:2},'sisventas/proveedores/provider':{activo:true,nombre:'Provider'}};
 for(const [p,raw]of Object.entries(data))if(Graph.roots.some(root=>p.startsWith(root+'/')))data[Graph.recordPath(p)+'/sourceHash']=F.sourceDigest(raw);
 const target=kind==='apply-costs'?'sisventas/listas_materiales/child':'sisventas/ventas/sale',hashPath=Graph.recordPath(target)+'/sourceHash';
 const input={request:{schema:1,operationId:'binding_test_op',kind,input:kind==='apply-costs'?{listKey:'list',expectedHash:F.sourceDigest(list)}:{orderKey:'order',status:'enviada',expectedHash:F.sourceDigest(order)}},actor:'admin',stamp:100,read:async p=>structuredClone(data[p]??null)};
 return {data,input,target,hashPath};
}
for(const kind of ['apply-costs','order-status']){
 test(kind+' binds the canonical original without adding a fake write and is deterministic',async()=>{const f=fixture(kind),before=structuredClone(f.data),first=await Business.plan(f.input),second=await Business.plan(f.input);a.deepEqual(second,first);a.deepEqual(f.data,before);a.equal(first.records.some(r=>r.path===f.target),false);a.ok(first.preconditions.some(c=>c.path===f.hashPath&&c.present&&c.value===F.sourceDigest(f.data[f.target])));});
 for(const [name,value]of [['absent',null],['unrelated','b'.repeat(64)],['malformed','bad']])test(kind+' rejects '+name+' graph hash',async()=>{const f=fixture(kind);f.data[f.hashPath]=value;await a.rejects(()=>Business.plan(f.input),{code:'SV_PURCHASE_BUSINESS_REVIEW'});});
 test(kind+' rejects a newer graph snapshot instead of rereading and accepting a different original',async()=>{const f=fixture(kind),read=f.input.read;f.input.read=async p=>{if(p===f.hashPath){f.data[f.target]={...f.data[f.target],changedAfterCaptured:true};f.data[p]=F.sourceDigest(f.data[f.target]);}return read(p);};await a.rejects(()=>Business.plan(f.input),{code:'SV_PURCHASE_BUSINESS_REVIEW'});});
}
function queryFixture(kind){
 const order={estado:'borrador',listaMaterialesId:'list',items:[{productoKey:'product',codigo:'P1',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:10}]},list={estado:'ordenada',compraConfirmacion:{estado:'completa'},ordenesIds:['order']};
 const revisionPath=Graph.ROOT+'/coverage/revision',data={[revisionPath]:5,'sisventas/ordenes/order':order,'sisventas/listas_materiales/list':list,'sisventas/inventario_operativo/product':{general:0,reservado:0,enCompra:2},'sisventas/proveedores/provider':{nombre:'Provider',activo:true}};
 const body=kind==='receipt'?{orderKey:'order',expectedHash:F.sourceDigest(order),lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider'}]}:{listKey:'list',expectedHash:F.sourceDigest(list)};
 const input={request:{schema:1,operationId:'query_binding_op',kind,input:body},actor:'admin',stamp:100,read:async p=>structuredClone(data[p]??null),query:async()=>({order:kind==='receipt'?structuredClone(order):{...structuredClone(order),estado:'recibida'}})};
 return {data,input,revisionPath};
}
for(const kind of ['receipt','close-purchase']){
 test(kind+' stable query pins the prior coverage and later change violates that exact precondition',async()=>{const f=queryFixture(kind),planned=await Business.plan(f.input),condition=planned.preconditions.find(c=>c.path===f.revisionPath);a.equal(condition.value,5);a.ok(planned.records.some(r=>r.path==='sisventas/listas_materiales/list'));f.data[f.revisionPath]=6;a.notEqual(condition.value,f.data[f.revisionPath]);const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(p=>[p,null])),{generation:'binding-fixture'});f.data[Graph.CONFIG]=graph.patch[Graph.CONFIG];f.data[Graph.ROOT+'/coverage']={...graph.patch[Graph.ROOT+'/coverage'],revision:6};await a.rejects(()=>require('../cotizador/purchase-approval-materializer').prepare({operationId:'query_binding_op',actorUid:'admin',authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:planned.purpose,records:planned.records,preconditions:planned.preconditions,read:f.input.read,stamp:100}),{code:'SV_PURCHASE_APPROVAL_ORIGINAL'});});
 test(kind+' rejects a newly pending order inserted after the old query snapshot',async()=>{const f=queryFixture(kind),query=f.input.query;f.input.query=async(...args)=>{const old=await query(...args);f.data['sisventas/ordenes/new_pending']={estado:'borrador',listaMaterialesId:'list'};f.data[f.revisionPath]++;return old;};await a.rejects(()=>Business.plan(f.input),e=>['SV_PURCHASE_REQUEST_REVIEW','SV_PURCHASE_CLOSE_REVIEW'].includes(e.code));});
}
