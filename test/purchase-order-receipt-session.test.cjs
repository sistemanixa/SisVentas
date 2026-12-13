'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Session=require('../js/core/purchase-order-receipt-session.v1');
const {fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
function database(databaseURL='https://orders.fixture.invalid/'){return {app:{options:{databaseURL}}};}
async function setup(){
 const f=await fixture(),entries=new Map();
 const sessionStorage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 let active=database();
 const start=(extra={})=>Session.create({...f.options,sessionStorage,database:active,activeDatabase:()=>active,...extra});
 return {f,entries,start,change:db=>active=db};
}
test('recepción recreada por host recupera el envío original sin repetirlo',async()=>{
 const {start,f,entries,change}=await setup(),s=start();
 f.mode('lost');
 await assert.rejects(s.commit(await s.prepare(f.request)),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 assert.equal(entries.size,1);
 change(database('https://orders-other.fixture.invalid'));
 assert.equal((await start().resolve(f.orderKey)).status,'none');
 change(database('https://ORDERS.fixture.invalid'));
 const result=await start().resolve(f.orderKey);
 assert.equal(result.status,'committed');
 assert.equal(result.operationId,'fixture-receipt-1');
 assert.deepEqual([entries.size,f.attempts,f.writes],[0,1,1]);
});
test('una referencia retirada no despacha aunque se conserve el mismo host',async()=>{
 const {start,f,change}=await setup(),s=start(),h=await s.prepare(f.request);
 change(database());
 await assert.rejects(s.commit(h),{code:'SV_OC_RECEIPT_SESSION'});
 assert.equal(f.attempts,0);
});
test('el host no degrada a memoria ni mezcla bases con parámetros o rutas',async()=>{
 const {start,change,f}=await setup();
 for(const sessionStorage of [undefined,null,{}])assert.throws(()=>start({sessionStorage}),TypeError);
 for(const url of ['http://a.invalid','https://a.invalid/path','https://a.invalid/?ns=other','https://a.invalid:8999','https://a_b.invalid']){
  change(database(url));assert.throws(()=>start(),TypeError);
 }
 assert.equal(f.reads.length,0);
});
test('el proyector recibe orden, SKU y venta al mismo tiempo y no puede cambiar sus saldos',async()=>{
 const {fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
 const Projection=require('../js/core/operational-read-model');
 const f=await fixture(),db=f.tree.sisventas,order=db.ordenes[f.orderKey];
 Object.assign(order,{ventaFbKey:'sale',ventaId:'V1'});
 Object.assign(order.items[0],{sourceLine:0,sourceSaleQty:2,sourceOriginalUnit:7});
 db.compras_resumen.ordenes[f.orderKey]=Projection.summary('ordenes',order);
 db.ventas={sale:{id:'V1',total:100,subtotal:100,iva:false,pagos:[{monto:100}],estadoPago:'pago_total',comisionHabilitada:true,comisionTotal:8,items:[{cod:'P',qty:2,punit:50,sub:100,costoUnitarioCompra:7,costoVersion:1}]}};
 f.request.lines[0].expectedItem=structuredClone(order.items[0]);
 f.request.lines[0].unitCost=9;
 const original=structuredClone(db);
 let received;
 const session=Session.create({...f.options,sessionStorage:{getItem:()=>null,setItem:assert.fail,removeItem:assert.fail},
  ...(()=>{const db=database();return {database:db,activeDatabase:()=>db};})(),
  projectSale:async input=>{
   received=structuredClone(input.changes);
   const [oc,sku,sale]=input.changes;
   sku.after.general=1000;
   return {patch:{[sale.path]:sale.after,[sku.path]:sku.after}};
  }});
 await assert.rejects(session.prepare(f.request),{code:'SV_OC_RECEIPT_REVIEW'});
 assert.equal(received.length,3);
 const [oc,sku,sale]=received;
 assert.equal(oc.after._svReadRevision,4);
 assert.equal(sku.after._svReadRevision,8);
 assert.equal(sku.after.general,11);
 assert.equal(oc.after._svReadOperation,sku.after._svReadOperation);
 assert.deepEqual(sale.before.pagos,sale.after.pagos);
 assert.deepEqual(db,original);
 assert.equal(f.attempts,0);
});
