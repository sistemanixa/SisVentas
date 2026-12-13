'use strict';
const{test}=require('node:test'),assert=require('node:assert/strict'),P=require('../cotizador/purchase-draft-delete-policy');
const input=()=>({order:{fbKey:'draft',estado:'borrador',origen:'manual',items:[{productoKey:'p',cantidadOrdenada:2,cantidadRecibida:0}]},inventoryByKey:{p:{general:7,reservado:3,consumido:1,enCompra:5,asignaciones:{other:{reservado:3}}}}});
test('any current draft can be deleted without a target whitelist, protected twin or expiry',()=>{for(const fbKey of ['draft','another-draft']){const args=input();args.order.fbKey=fbKey;const p=P.plan(args);assert.equal(p.patch['sisventas/ordenes/'+fbKey],null);assert.deepEqual(p.patch['sisventas/inventario_operativo/p'],{...args.inventoryByKey.p,enCompra:3});assert.equal(Object.keys(p.patch).length,2);}});
for(const [name,modify]of Object.entries({received:x=>x.order.estado='recibida',partial:x=>x.order.estado='recepcion_parcial',receipt:x=>x.order.recepciones=[{id:'r'}],receivedQuantity:x=>x.order.items[0].cantidadRecibida=1,stringReceived:x=>x.order.items[0].cantidadRecibida='0',pending:x=>x.order.recepcionPendiente=true,insufficient:x=>x.inventoryByKey.p.enCompra=1,missingInventory:x=>delete x.inventoryByKey.p,ambiguousSale:x=>x.order.ventaId='V-LEGACY',missingLinkedList:x=>x.order.listaMaterialesId='list'}))test(name+' is rejected without changing inputs',()=>{const x=input();modify(x);const before=structuredClone(x);assert.throws(()=>P.plan(x));assert.deepEqual(x,before);});
test('explicit sale and list backlinks are removed without changing stock on hand or another order',()=>{const x=input();Object.assign(x.order,{ventaFbKey:'s',listaMaterialesId:'l'});x.sale={ordenesCompraIds:['draft','other'],compraEstado:'pendiente'};x.list={ordenesIds:['draft','other'],estado:'en_compra'};const p=P.plan(x);assert.deepEqual(p.patch['sisventas/ventas/s'].ordenesCompraIds,['other']);assert.deepEqual(p.patch['sisventas/listas_materiales/l'].ordenesIds,['other']);assert.equal(p.patch['sisventas/inventario_operativo/p'].general,7);assert.equal(p.patch['sisventas/inventario_operativo/p'].reservado,3);assert.equal(p.patch['sisventas/ordenes/other'],undefined);});
test('empty draft has no stock mutation',()=>{const x=input();x.order.items=[];assert.deepEqual(P.plan(x).patch,{'sisventas/ordenes/draft':null});});
test('received cancellation retains the complete original and receipt history while reverting physical stock',()=>{const x=input();Object.assign(x.order,{estado:'recibida',recepciones:[{id:'r',fecha:'2026-01-01'}]});x.order.items[0].cantidadRecibida=2;const before=structuredClone(x),p=P.cancellationPlan(x);const{fbKey,...original}=x.order;assert.deepEqual(p.patch['sisventas/ordenes/draft'],{...original,estado:'cancelada',anulada:true});assert.deepEqual(p.patch['sisventas/inventario_operativo/p'],{...x.inventoryByKey.p,general:5});assert.deepEqual(x,before);});
test('permanent policy is branded, checks current coordination and never reads complete orders',async()=>{const runtime={coordinated:true,readOnly:false,commercialPages:true,clientAccounts:true,operationalSummaries:true,saleDeleteRelations:true},p=P.create({runtime:()=>runtime}),reads=[];const read=async k=>{reads.push(k);return{schema:1,ready:true,writerSchema:2,nativeCollectionsReady:true,nativeCollectionsSchema:1};};assert.equal(P.isPolicy(p),true);assert.equal(P.isPolicy({...p}),false);assert.equal(p.configured(),true);await p.plan({...input(),read});assert.equal(reads.length,4);assert.equal(reads.some(k=>k.startsWith('sisventas/')),false);runtime.saleDeleteRelations=false;await assert.rejects(p.assertCurrent(read));});

for(const [name,change]of Object.entries({insufficientPhysical:x=>x.inventoryByKey.p.general=1,pendingReceipt:x=>x.order.recepcionPendiente=true,alreadyCancelled:x=>x.order.estado='cancelada'}))test('cancellation '+name+' is rejected atomically',()=>{const x=input();x.order.estado='recibida';x.order.items[0].cantidadRecibida=2;change(x);const original=structuredClone(x);assert.throws(()=>P.cancellationPlan(x));assert.deepEqual(x,original);});

for(const linked of [false,true])test('La anulación anterior conserva el inventario con revisión física y sus costos, venta vinculada '+linked,()=>{
 const x=input();
 x.order.estado='recibida';
 x.order.items[0].cantidadRecibida=2;
 x.inventoryByKey.p={general:7,enCompra:0,stockFlowRevision:0};
 if(linked){
  x.order.ventaFbKey='v';
  x.sale={ordenesCompraIds:['draft'],items:[{productoKey:'p',costoTotalCompra:24}],comision:7};
 }
 const before=structuredClone(x);
 assert.throws(()=>P.cancellationPlan(x),{code:'SV_PURCHASE_DRAFT_DELETE_BLOCKED',message:/nuevo inventario/});
 assert.deepEqual(x,before);
});
