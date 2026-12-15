'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const Request=require('../cotizador/purchase-commercial-request'),Materializer=require('../cotizador/purchase-approval-materializer'),Wire=require('../cotizador/commercial-models/purchase-approved-wire.v1'),Graph=require('../cotizador/sale-delete-target-index'),Operational=require('../cotizador/operational-read-model'),F=require('../cotizador/sale-financial-dependencies-model'),Receipt=require('../cotizador/purchase-receipt-plan'),Project=require('../cotizador/purchase-commercial-projections'),Pages=require('../cotizador/commercial-pages-projections'),Accounts=require('../cotizador/client-account-projections');
function put(t,p,v){const ks=p.split('/');let n=t;for(const k of ks.slice(0,-1))n=n[k]??={};if(v===null)delete n[ks.at(-1)];else n[ks.at(-1)]=structuredClone(v);}
async function fixture(linked=true){
 const sale={id:'V1',fecha:'2026-12-13',cliente:'Ficticio',responsableUid:'actor',total:100,subtotal:100,iva:0,estadoPago:'pago_total',pagos:[{monto:100}],comisionTotal:8,items:[{productoKey:'product',qty:2,punit:50,sub:100,costoUnitarioCompra:7,costoTotalCompra:14,costoUnitarioPresupuestado:7,costoTotalPresupuestado:14,costoVersion:1}],costoTotal:14,ordenesCompraIds:['order'],_svReadRevision:7};
 const order={numero:'OC-0001',estado:'borrador',...(linked?{ventaFbKey:'sale',ventaId:'V1'}:{}),items:[{productoKey:'product',cantidadOrdenada:2,cantidadRecibida:0,costoUnitario:7,costoUnitarioPresupuestado:7,sourceLine:0,sourceSaleQty:2,sourceOriginalUnit:7}]},stock={general:10,enCompra:2,stockFlowRevision:1},payments=linked?{pay:{ventaFbKey:'sale',monto:100,fecha:'2026-12-13'}}:{},tree={};
 for(const[p,v]of Object.entries({'sisventas/ordenes/order':order,'sisventas/inventario_operativo/product':stock}))for(const[k,x]of Object.entries(Operational.plan(p,null,v,'seed')))put(tree,k,x);
 if(linked)put(tree,'sisventas/ventas/sale',sale);for(const[k,v]of Object.entries(payments))put(tree,'sisventas/pagos/'+k,v);
 const generation='clean-commercial',sales=linked?{sale}:{};
 const graph=await Graph.prepare(Object.fromEntries(Graph.roots.map(r=>[r,r==='sisventas/ventas'?sales:r==='sisventas/ordenes'?tree.sisventas.ordenes:r==='sisventas/pagos'?payments:null])),{generation});
 const pages=await Pages.prepare({sales,payments,owner:()=> 'actor',generation,nativeCollections:true}),accounts=await Accounts.prepare({sales,payments,customers:{clients:{},index:{},structures:{}},budgets:{},owner:()=> 'actor',generation});
 for(const built of [graph,pages,accounts])for(const[p,v]of Object.entries(built.patch))put(tree,p,v);
 for(const p of ['sv_commercial_pages_config','sv_client_accounts_config'])put(tree,p,{schema:1,generation,ready:true,nativeCollectionsReady:true,nativeCollectionsSchema:1});put(tree,'sv_operational_read_config',{schema:1,ready:true});
 const read=async p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],tree)??null),original=await read('sisventas/ordenes/order'),line={index:0,quantity:1,unitCost:9,provider:'Ficticio',providerKey:'provider',expectedItem:original.items[0]};
 return{tree,read,sale,order:original,stock:await read('sisventas/inventario_operativo/product'),line,async prepare(){const planned=await Request.plan({request:{kind:'receipt',operationId:'operation1',orderKey:'order',lines:[line]},read,actor:'actor',stamp:200});return Materializer.prepare({operationId:'operation1',actorUid:'actor',authority:{role:'admin',permissionRevision:1,accessVersion:null},purpose:'purchase-receipt',records:planned.records,read,stamp:200});}};
}
for(const linked of [false,true])test('recepción comercial limpia '+(linked?'vinculada':'standalone')+' y proyección posterior canónica',async()=>{
 const f=await fixture(linked),before=structuredClone(f.tree),r=await f.prepare(),patch=Wire.buildPatch(r.approval);
 a.equal(patch['sisventas/inventario_operativo/product/general'],11);a.equal(patch['sisventas/inventario_operativo/product/enCompra'],1);a.equal(patch['sisventas/inventario_operativo/product/stockFlowRevision'],2);a.equal(patch['sisventas/compras_resumen/inventario_operativo/product/stockFlowRevision'],2);
 a.ok(!Object.keys(patch).some(p=>/\/(reservado|asignaciones|consumido|rendicionesOT)(\/|$)/.test(p)));a.ok(r.approval.preconditions.some(c=>c.path==='sisventas/inventario_operativo/product/stockFlowRevision'&&c.value===1));a.ok(r.approval.preconditions.some(c=>c.path==='sisventas/inventario_operativo/product/reservado'&&c.present===false));
 put(f.tree,'sv_purchase_approvals/operation1',r.approval);put(f.tree,'sv_purchase_approval_sources/operation1',r.privateSource);for(const[p,v]of Object.entries(patch))put(f.tree,p,v);
 if(linked){a.equal(await f.read('sisventas/ventas/sale/_svReadRevision'),8);a.equal(await f.read('sisventas/ventas/sale/costoTotal'),16);a.equal(await f.read('sisventas/ventas/sale/total'),100);a.equal(await f.read('sisventas/ventas/sale/comisionTotal'),8);}
 const projection=await Project.prepare({operationId:'operation1',read:f.read});a.equal(projection.alreadyProcessed,false);a.ok(!Object.keys(projection.patch).some(p=>p.startsWith('sisventas/')));
 for(const[p,v]of Object.entries(projection.patch))put(f.tree,p,v);a.equal(await f.read('sv_purchase_pending/operation1'),null);a.equal(await f.read('sv_commercial_pages_config/ready'),true);a.equal((await Project.prepare({operationId:'operation1',read:f.read})).alreadyProcessed,true);
 a.deepEqual(f.tree.sisventas.pagos??null,before.sisventas.pagos??null);a.equal(await f.read('sisventas/inventario_operativo/product/general'),11);
});
test('stock limpio híbrido o revisión inválida no produce plan',async()=>{const f=await fixture();for(const extra of [{reservado:0},{asignaciones:{}},{rendicionesOT:{}},{consumido:0},{stockFlowRevision:-1},{stockFlowRevision:1.5},{stockFlowRevision:Number.MAX_SAFE_INTEGER}])a.throws(()=>Receipt.plan({operationId:'operation1',orderKey:'order',order:f.order,sale:f.sale,inventory:{product:{...f.stock,...extra}},lines:[f.line],stamp:200,actor:'actor'}));});
test('decimal físico y pending usan misma suma canónica',async()=>{const f=await fixture(false),order=structuredClone(f.order);order.items[0].cantidadOrdenada=.2;const line={...f.line,quantity:.2,expectedItem:order.items[0]};const r=Receipt.plan({operationId:'operation1',orderKey:'order',order,inventory:{product:{...f.stock,general:.1,enCompra:.2}},lines:[line],stamp:200,actor:'actor'});a.equal(r.inventory.product.general,.3);a.equal(r.inventory.product.enCompra,0);a.equal(r.inventory.product.stockFlowRevision,2);});
test('dos líneas del mismo SKU producen un incremento físico y replay no duplica',async()=>{const f=await fixture(false),order=structuredClone(f.order);order.items.push(structuredClone(order.items[0]));const lines=order.items.map((item,index)=>({...f.line,index,expectedItem:item}));const args={operationId:'operation1',orderKey:'order',order,inventory:{product:{...f.stock,enCompra:4}},lines,stamp:200,actor:'actor'};const r=Receipt.plan(args);a.equal(r.inventory.product.general,12);a.equal(r.inventory.product.enCompra,2);a.equal(r.inventory.product.stockFlowRevision,2);a.throws(()=>Receipt.plan({...args,order:r.order,inventory:r.inventory}));});
test('cantidad limpia mayor a dos decimales rechazada sin redondear precios ni históricos',async()=>{const f=await fixture(false),base={operationId:'operation1',orderKey:'order',order:f.order,inventory:{product:f.stock},stamp:200,actor:'actor'};a.throws(()=>Receipt.plan({...base,lines:[{...f.line,quantity:.001}]}));const r=Receipt.plan({...base,lines:[{...f.line,quantity:.01,unitCost:9.123456}]});a.equal(r.order.items[0].ultimoCostoReal,9.123456);a.equal(r.order.items[0].cantidadRecibida,.01);});
for(const linked of [false,true])test('clean receipt binds every changed scalar to its previous value, linked='+linked,async()=>{
 const f=await fixture(linked),{approval}=await f.prepare();
 a.deepEqual(approval.preconditions.slice(0,approval.targets.length).map(c=>c.path),approval.targets.map(c=>c.path));
 const old=new Map(approval.preconditions.map(c=>[c.path,c]));
 for(const t of approval.targets){
  const value=await f.read(t.path),condition=old.get(t.path);
  a.ok(condition,t.path);a.equal(condition.present,value!==null,t.path);
  if(condition.present)a.deepEqual(condition.value,value,t.path);
 }
 a.equal(old.get('sisventas/ordenes/order/estado').value,f.order.estado);
 if(linked)a.equal(old.get('sisventas/ventas/sale/items/0/costoTotalCompra').value,f.sale.items[0].costoTotalCompra);
});
module.exports={fixture,put};
