'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Module=require('../js/core/purchase-order-sale-projection.v1'),Models=require('../js/core/purchase-order-models.v1'),Operational=require('../js/core/operational-read-model'),Graph=require('../cotizador/sale-delete-target-index'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections'),Financial=require('../cotizador/sale-financial-dependencies-model'),Index=require('../cotizador/payment-membership-index'),Shape=require('../cotizador/purchase-exterior-source-shape');
function put(tree,path,value){const keys=path.split('/');let row=tree;for(const k of keys.slice(0,-1))row=row[k]??={};if(value===null)delete row[keys.at(-1)];else row[keys.at(-1)]=structuredClone(value);}
function get(tree,path){return structuredClone(path.split('/').reduce((v,k)=>v?.[k],tree)??null);}
async function fixture({partialTrial=false}={}){
 const operationId='fixture-receipt',saleKey='sale',orderKey='order',generation='fixture-generation-1',before={id:'V1',fecha:'2026-12-13',cliente:partialTrial?'PRUEBA':'Cliente ficticio',responsableUid:'actor',total:100,subtotal:100,iva:0,estadoPago:partialTrial?'pago_parcial':'pago_total',pagos:[{monto:partialTrial?35:100}],comisionados:['actor'],comisionTotal:8,items:[{productoKey:'product',cod:'P',qty:2,punit:50,sub:100,costoUnitarioCompra:7,costoTotalCompra:14,costoUnitarioPresupuestado:7,costoTotalPresupuestado:14,costoVersion:1}],costoTotal:14,ordenesCompraIds:[orderKey]},order={numero:'OC-0001',origen:'venta',estado:'borrador',ventaFbKey:saleKey,ventaId:'V1',_svReadRevision:2,_svReadOperation:'previous',items:[{productoKey:'product',codigo:'P',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:7,costoUnitarioPresupuestado:7,sourceLine:0,sourceSaleQty:2,sourceOriginalUnit:7}]},stock={general:10,enCompra:2,stockFlowRevision:1,_svReadRevision:4,_svReadOperation:'previous'},payments={pay:{id:'P1',ventaFbKey:saleKey,monto:partialTrial?35:100,medio:'transferencia',fecha:'2026-12-13'}},lines=[{index:0,quantity:1,unitCost:9,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(order.items[0])}];
 const result=await Models.create().plan('receipt',{operationId,orderKey,order,sale:before,inventory:{product:stock},lines,stamp:200,actor:'actor'}),sourceSale='sisventas/ventas/'+saleKey,sourceOrder='sisventas/ordenes/'+orderKey,sourceStock='sisventas/inventario_operativo/product',orderAfter=Operational.plan(sourceOrder,order,result.order,operationId)[sourceOrder],stockAfter=Operational.plan(sourceStock,stock,result.inventory.product,operationId)[sourceStock],changes=[{path:sourceSale,before,after:result.sale},{path:sourceOrder,before:order,after:orderAfter},{path:sourceStock,before:stock,after:stockAfter}],state={};
 for(const r of changes)put(state,r.path,r.before);for(const[id,p]of Object.entries(payments))put(state,'sisventas/pagos/'+id,p);
 const sources=Object.fromEntries(Graph.roots.map(root=>[root,root==='sisventas/ventas'?{sale:before}:root==='sisventas/ordenes'?{order}:root==='sisventas/pagos'?payments:null])),graph=await Graph.prepare(sources,{generation}),pages=await Pages.prepare({sales:{sale:before},payments,owner:()=> 'actor',generation,nativeCollections:true}),accounts=await Accounts.prepare({sales:{sale:before},payments,customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation}),paymentIndex=Index.buildIndex(payments,{generation:'fixture-payment-index',ready:true});
 for(const built of [graph,pages,accounts,paymentIndex])for(const[path,value]of Object.entries(built.patch))put(state,path,value);
 put(state,'sv_commercial_pages_config',{schema:1,generation,ready:true,nativeCollectionsReady:true,nativeCollectionsSchema:1});put(state,'sv_client_accounts_config',{schema:1,generation,ready:true});put(state,Shape.recordPath(sourceSale),Shape.image(sourceSale,before));
 const reads=[],readFresh=async path=>{reads.push(path);return get(state,path);};
 return{state,reads,orderKey,order,stock,lines,stamp:200,actor:'actor',before,after:result.sale,changes,sources,sourceSale,sourceOrder,sourceStock,payments,operationId,saleKey,readFresh,generation};
}
if(require.main===module){
test('genuine receipt plus genuine canonical projectors updates sale/order Graph and SourceShape together',async()=>{const f=await fixture(),before=structuredClone(f.state),projectSale=Module.create(),r=await projectSale(f);assert.deepEqual(f.state,before);assert.deepEqual(r.patch[f.sourceSale],f.after);assert.equal(Object.hasOwn(r.patch,f.sourceOrder),false);assert.equal(Object.hasOwn(r.patch,f.sourceStock),false);assert.equal(r.patch[Graph.recordPath(f.sourceSale)].sourceHash,Financial.sourceDigest(f.after));assert.equal(r.patch[Graph.recordPath(f.sourceOrder)].sourceHash,Financial.sourceDigest(f.changes[1].after));assert.deepEqual(r.patch[Shape.recordPath(f.sourceSale)],Shape.image(f.sourceSale,f.after));assert.equal(r.sourceAfter[f.sourceOrder],Financial.sourceDigest(f.changes[1].after));assert.deepEqual(r.preconditions[f.sourceSale],f.before);assert.ok(Object.hasOwn(r.preconditions,Graph.ROOT+'/coverage'));assert.ok(Object.hasOwn(r.preconditions,Index.COVERAGE_PATH));assert.ok(!f.reads.includes('sisventas/ventas'));assert.ok(!f.reads.includes('sv_usuarios'));});
test('full Graph accumulator matches a genuine rebuild, while paid amount, accounts and raw commissions stay unchanged',async()=>{const f=await fixture(),r=await Module.create()(f),next=structuredClone(f.state);for(const change of f.changes)put(next,change.path,change.after);for(const[path,value]of Object.entries(r.patch))put(next,path,value);const rebuilt=await Graph.prepare({...f.sources,'sisventas/ventas':{sale:f.after},'sisventas/ordenes':{order:f.changes[1].after}},{generation:f.generation});assert.equal(get(next,Graph.ROOT+'/coverage').sourceAccumulator,rebuilt.coverage.sourceAccumulator);assert.equal(get(next,Graph.ROOT+'/coverage').records,rebuilt.coverage.records);const pageBefore=get(f.state,'sv_commercial_pages/v1/records/sales/sale'),pageAfter=get(next,'sv_commercial_pages/v1/records/sales/sale');for(const field of ['totalCents','paidCents','balanceCents','ownerUid'])assert.equal(pageAfter[field],pageBefore[field]);assert.deepEqual(get(next,'sisventas/pagos/pay'),f.payments.pay);assert.equal(get(next,f.sourceSale).comisionTotal,8);assert.deepEqual(get(next,'sv_client_accounts/v1/coverage/all'),get(f.state,'sv_client_accounts/v1/coverage/all'));});
test('sale-only callback is rejected before reading or producing a partial global projection',async()=>{const f=await fixture();await assert.rejects(Module.create()({...f,changes:undefined}),{code:'SV_OC_SALE_CHANGESET_REQUIRED'});assert.equal(f.reads.length,0);});
test('missing or stale coverage and actual missing SourceShape fail closed',async()=>{for(const path of [Graph.ROOT+'/coverage','sv_commercial_pages/v1/coverage','sv_client_accounts/v1/coverage/all',Index.COVERAGE_PATH,Shape.recordPath('sisventas/ventas/sale')]){const f=await fixture();put(f.state,path,null);await assert.rejects(Module.create()(f));}const f=await fixture();put(f.state,'sv_commercial_pages_config/ready',false);await assert.rejects(Module.create()(f));});
test('changed original or Graph before hash cannot be bypassed by an otherwise valid cost result',async()=>{const f=await fixture();put(f.state,f.sourceSale+'/total',101);await assert.rejects(Module.create()(f));const g=await fixture();put(g.state,Graph.recordPath(g.sourceOrder)+'/sourceHash','0'.repeat(64));await assert.rejects(Module.create()(g));});
test('forged public price/payment/commission or order/stock postimage rejects against the real receipt model',async()=>{for(const mutate of [f=>{f.after.total=101;f.changes[0].after=f.after;},f=>{f.after.items[0].punit=51;f.changes[0].after=f.after;},f=>{f.after.comisionTotal=9;f.changes[0].after=f.after;},f=>f.changes[1].after.items[0].cantidadRecibida=2,f=>f.changes[2].after.general=999]){const f=await fixture();mutate(f);await assert.rejects(Module.create()(f));assert.equal(f.reads.length,0);}});
test('read denial and a finite metadata budget propagate without a fallback or partial result',async()=>{const f=await fixture();await assert.rejects(Module.create()({...f,readFresh:async()=>{throw Object.assign(Error('Synthetic denied read'),{code:'PERMISSION_DENIED'});}}),{code:'PERMISSION_DENIED'});await assert.rejects(Module.create({maxReads:2})(f),{code:'SV_OC_SALE_PROJECTION_LIMIT'});});
test('browser without the real canonical dependency set is unavailable, not a mocked positive',()=>{const context={structuredClone};vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../js/core/purchase-order-sale-projection.v1'),'utf8'),context);assert.equal(context.require,undefined);assert.throws(()=>context.SVPurchaseOrderSaleProjection.create(),e=>e.code==='SV_OC_SALE_PROJECTION_UNAVAILABLE');});

}
module.exports={fixture,put,get};
if(require.main===module)test('sesión OC compone la recepción vinculada y recupera el pago y el grafo tras perder la respuesta',async()=>{
 const Host=require('../js/core/purchase-order-receipt-session.v1');
 const f=await fixture(),state=f.state,operationId=f.operationId;
 const order=f.changes[1].before,stock=f.changes[2].before;
 put(state,'sisventas/config/stockFlow',{schema:1,ready:true,cutId:'cut'});
 put(state,'sisventas/compras_resumen/ordenes/order',Operational.summary('ordenes',order));
 put(state,'sisventas/compras_resumen/inventario_operativo/product',Operational.summary('inventario_operativo',stock));
 const database={app:{options:{databaseURL:'https://oc.fixture.invalid'}}},actor={uid:'actor'},cache=new Map();
 let submitted=0,verified=false;
 const make=()=>Host.create({database,activeDatabase:()=>database,
  sessionStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)},
  operationId:()=>operationId,now:()=>200,capture:()=>actor,current:a=>a===actor,canReceive:()=>true,
  projectSale:Module.create(),readFresh:async path=>get(state,path),
  compareAndUpdate:async ({patch,preconditions})=>{
   submitted++;
   for(const [path,value] of Object.entries(preconditions))assert.deepEqual(get(state,path),value,path);
   for(const [path,value] of Object.entries(patch))put(state,path,value);
   verified=true;throw Error('Respuesta perdida');
  }});
 const session=make();
 const h=await session.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:1,unitCost:9,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(order.items[0])}]});
 await assert.rejects(session.commit(h),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 assert.equal(verified,true);
 assert.equal((await make().resolve('order')).status,'committed');
 assert.equal(submitted,1);
 assert.equal(cache.size,0);
 for(const c of f.changes)assert.deepEqual(get(state,c.path),c.after,c.path);
 assert.equal(get(state,'sisventas/compras_resumen/inventario_operativo/product').general,11);
 assert.deepEqual(get(state,'sisventas/pagos/pay'),f.payments.pay);
 const rebuilt=await Graph.prepare({...f.sources,'sisventas/ventas':{sale:f.after},'sisventas/ordenes':{order:f.changes[1].after}},{generation:f.generation});
 assert.equal(get(state,Graph.ROOT+'/coverage').sourceAccumulator,rebuilt.coverage.sourceAccumulator);
});

if(require.main===module)test('linked receipt advances the source revision once and binds it to the sale image',async()=>{
 const f=await fixture(),projection=await Module.create()(f);
 const sale=projection.patch[f.sourceSale],shape=projection.patch[Shape.recordPath(f.sourceSale)];
 assert.equal(sale._svReadRevision,(f.before._svReadRevision??0)+1);
 assert.equal(sale._svReadOperation,f.operationId);
 assert.equal(shape.sourceRevision,sale._svReadRevision);
 assert.deepEqual(shape,Shape.image(f.sourceSale,sale));
});
