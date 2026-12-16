'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {createUI}=require('./helpers/v4-oc-annul-dom.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
async function run(){
 const x=await fixture({received:false,partialTrial:true}),{f,tree}=x;
 tree.sisventas.inventario_operativo.other={general:77,enCompra:1,stockFlowRevision:3};
 tree.sisventas.clientes={other:{nombre:'Control',id:'OTRO'}};
 assert.equal(tree.sisventas.ventas.sale.cliente,'PRUEBA');
 assert.equal(tree.sisventas.pagos.pay.monto,35); const before=structuredClone(tree); const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 const item=tree.sisventas.ordenes.order.items[0];
 const handle=await adapter.prepare({orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,
  providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(item)}]});
 assert.equal((await adapter.commit(handle)).status,'committed');
 const read=()=>tree.sisventas.inventario_operativo.product;
 assert.equal(read().general,12);
 const order=structuredClone(tree.sisventas.ordenes.order),sale=structuredClone(tree.sisventas.ventas);
 assert.equal(order.totalRealRecibido,24);
 const ui=createUI(x),view=await ui.open();
 ui.fill(view);await ui.c.submitCancellationDeclaration();
 assert.equal(x.calls,1);assert.equal(f.writes,2);assert.equal(read().general,10);
 assert.equal(tree.sisventas.compras_resumen.inventario_operativo.product.general,10);

 const restored=tree.sisventas.ventas.sale;
 assert.equal(sale.sale.costoTotal,24);
 assert.equal(sale.sale.total-sale.sale.costoTotal,76);
 assert.equal(restored.costoTotal,14);
 assert.equal(restored.total-restored.costoTotal,86);
 assert.equal(restored.items[0].costoUnitarioCompra,7);
 assert.equal(restored.items[0].costoTotalCompra,14);
 assert.equal(restored.compraEstado,'preparacion');
 assert.equal(restored._svReadRevision,sale.sale._svReadRevision+1);
 assert.equal(restored._svReadOperation,'ui-annul-1');
 assert.equal(Object.keys(restored.recepcionesAplicadas||{}).length,0);
 for(const field of ['productoKey','qty','punit','sub','costoUnitarioPresupuestado','costoTotalPresupuestado'])
  assert.deepEqual(restored.items[0][field],before.sisventas.ventas.sale.items[0][field]);
 assert.deepEqual(tree.sisventas.ordenes.order.recepciones,order.recepciones);
 assert.equal(tree.sisventas.ordenes.order.totalRealRecibido,24);
 assert.equal(x.cache.size,0); assert.deepEqual(tree.sisventas.pagos,before.sisventas.pagos);
 assert.deepEqual(tree.sisventas.clientes,before.sisventas.clientes);
 assert.deepEqual(tree.sisventas.inventario_operativo.other,before.sisventas.inventario_operativo.other);
 for(const k of ['comisionTotal','comisionados','pagos','total','estadoPago'])assert.deepEqual(tree.sisventas.ventas.sale[k],before.sisventas.ventas.sale[k]); const diffs=[];
 function compare(a,b,p){
 if(require('node:util').isDeepStrictEqual(a,b))return;
 if([a,b].every(x=>x&&typeof x==='object')){
 for(const k of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[k],b[k],p+'/'+k);
 }else diffs.push({path:p,before:a,after:b});
 }
 compare(before,tree,'');
 return {diffs,before,tree}; }
const audit=new Set([
 'recepcionesAplicadas','conciliacionCompraActualizadaEn','conciliacionCompraActualizadaPor',
 '_svReadRevision','_svReadOperation','recibidoEn','recepciones','anulacionRecepcion',
 'stockFlowRevision','operaciones'
]);
function classify(path){
 if(/^\/(sisventas\/compras_resumen|sv_sale_delete_relations|sv_commercial_pages|sv_purchase_exterior_source_shapes)\//.test(path))return 'derivado';
 assert.match(path,/^\/sisventas\/(ventas\/sale|ordenes\/order|inventario_operativo\/product)\//);
 return audit.has(path.split('/').at(-1))?'evidencia':'comercial';
}
test('PRUEBA · la anulación revierte el ingreso físico y conserva diferencias identificables',async t=>{
 const {diffs,before,tree}=await run();
 const origins=tree.sv_purchase_receipt_origins;
 assert.deepEqual(Object.keys(origins),['v1']);
 assert.deepEqual(Object.keys(origins.v1),['fixture-receipt-1']);
 const {reversedBy,...record}=origins.v1['fixture-receipt-1'];
 assert.equal(reversedBy,'ui-annul-1');
 assert.ok(require('../cotizador/purchase-receipt-identity-v4').verify({orderKey:'order',order:tree.sisventas.ordenes.order,operationId:'fixture-receipt-1',record}));
 assert.equal(diffs.length,65);
 const report=diffs.filter(d=>d.path!=='/sv_purchase_receipt_origins').map(({path})=>[classify(path),path]);
 assert.equal(new Set(report.map(row=>row[1])).size,64);
 const counts={};
 for(const [group] of report)counts[group]=(counts[group]||0)+1;
 t.diagnostic(JSON.stringify(counts));
 if(process.env.SV_PRUEBA_DIFF==='1')for(const row of report)t.diagnostic(row.join(' '));
 assert.deepEqual(counts,{comercial:18,derivado:33,evidencia:13});
 assert.equal(before.sisventas.ventas.sale.costoTotal,14);
 assert.equal(tree.sisventas.ventas.sale.costoTotal,14);
 assert.equal(tree.sisventas.ordenes.order.estado,'cancelada');
 assert.equal(tree.sisventas.inventario_operativo.product.enCompra,0);
 assert.equal(tree.sisventas.inventario_operativo.product.stockFlowRevision,3);
 if(process.env.SV_PRUEBA_STRICT==='1')assert.deepEqual(tree,before,'La anulación sola no restituye el estado original');
});
