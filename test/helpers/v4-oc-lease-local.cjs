'use strict';
const assert=require('node:assert/strict');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const {createLocalTrial}=require('../../cotizador/oc-standalone-lease-v4');
const {fixture}=require('./purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./v4-oc-plan-measure.fixture.cjs');
function wire(v){
 if(v==null||typeof v!=='object')return v??null;
 const pairs=Object.entries(v).map(([k,x])=>[k,wire(x)]).filter(([,x])=>x!==null);
 if(!pairs.length)return null;
 return Array.isArray(v)?Array.from({length:+pairs.at(-1)[0]+1},(_,i)=>wire(v[i])):Object.fromEntries(pairs);
}
async function run({kind,databaseURL,seed,read,accessToken,fetchImpl=fetch,now=Date.now,trace=[]}){
 assert.match(databaseURL,/^http:\/\/127\.0\.0\.1:\d+\/\?ns=demo-[a-z0-9-]+$/);
 assert.ok(['standalone','linked'].includes(kind));
 const {before}=await capture(kind),f=await fixture();
 let submitted;
 const handle=createLocalTrial({databaseURL,Adapter,Projection,Joint,now,accessToken,
  businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})},
  fetchImpl:async(u,o)=>{
   if(o.method==='PATCH')submitted=JSON.parse(o.body);
   const response=await fetchImpl(u,o);
   trace.push([o.method,new URL(u).pathname,response.status]);
   return response;
  }});
 await seed(wire(before));
 if(kind==='linked'){
  const src=await require('../purchase-order-sale-projection.test.cjs').fixture();
  f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};
 }
 const orderPath='sisventas/ordenes/'+f.request.orderKey;
 const order=await read(orderPath);
 for(const l of f.request.lines)l.expectedItem=order.items[l.index];
 let response;
 const port=Joint.client(async intent=>{
  response=await handle({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/confirm',
   {databaseURL,cutId:'fixture-cut',intent});
  return {committed:response.status===200,operationId:intent.operationId};
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const client=Adapter.create({...f.options,...port,now,readFresh:read,projectSale:Projection.create()});
 const result=await client.commit(await client.prepare(f.request));
 assert.equal(response?.status,200);
 assert.equal(result.status,'committed');
 const sku='sisventas/inventario_operativo/product';
 const stock=await read(sku),mirror=await read('sisventas/compras_resumen/inventario_operativo/product');
 assert.equal(stock.general,before.sisventas.inventario_operativo.product.general+f.request.lines[0].quantity);
 assert.equal(mirror.general,stock.general);
 assert.equal((await read(orderPath)).recepciones.filter(x=>x.id===result.operationId).length,1);
 if(kind==='linked'){
  const sale=await read('sisventas/ventas/sale');
  assert.equal(sale._svReadRevision,(before.sisventas.ventas.sale._svReadRevision||0)+1);
  assert.deepEqual(await read('sisventas/pagos/pay'),wire(before.sisventas.pagos.pay));
 }
 assert.equal(trace.filter(([m])=>m==='PATCH').length,1);
 const entries=Object.entries(submitted);
 for(let i=0;i<entries.length;i+=8){
  await Promise.all(entries.slice(i,i+8).map(async([path,value])=>{
   assert.deepEqual(wire(await read(path)),wire(value),path);
  }));
 }
 return {kind,status:result.status,general:stock.general,verified:entries.length};
}
module.exports={run,wire};
