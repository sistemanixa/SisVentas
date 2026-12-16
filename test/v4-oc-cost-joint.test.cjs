'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
const {set,get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Operational=require('../js/core/operational-read-model');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const F=require('../cotizador/sale-financial-dependencies-model');
const G=require('../cotizador/sale-delete-target-index');
const Shape=require('../cotizador/purchase-exterior-source-shape');
const Identity=require('../cotizador/purchase-receipt-identity-v4');
const Pages=require('../cotizador/commercial-pages-projections');
const Accounts=require('../cotizador/client-account-projections');
const review={code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409};
async function two(second=true){
 const x=await fixture({received:false,partialTrial:true}),{tree:t,f}=x,b=t.sisventas;
 const sale=b.ventas.sale,orders=b.ordenes;
 sale.ordenesCompraIds.push('other');
 orders.order.items[0].cantidadOrdenada=1;
 orders.other={...structuredClone(orders.order),numero:'OC-0002'};
 for(const [k,o] of Object.entries(orders))b.compras_resumen.ordenes[k]=Operational.summary('ordenes',o);
 const generation=t.sv_commercial_pages_config.generation;
 const sources=Object.fromEntries(G.roots.map(p=>[p,get(t,p)])),data={generation,sales:b.ventas,payments:b.pagos,owner:()=> 'actor'};
 for(const built of [await G.prepare(sources,{generation}),await Pages.prepare({...data,nativeCollections:true}),
  await Accounts.prepare({...data,customers:{clients:{},index:{},structures:{}},budgets:{}})]){
  for(const [path,v] of Object.entries(built.patch))set(t,path,v);
 }
 set(t,Shape.recordPath('sisventas/ventas/sale'),Shape.image('sisventas/ventas/sale',sale));
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 let stamp=199;
 const adapter=Adapter.create({...f.options,...port,now:()=>++stamp,projectSale:Projection.create()});
 for(const orderKey of second?['order','other']:['order']){
  const current=b.ordenes[orderKey];
  await adapter.commit(await adapter.prepare({orderKey,expectedRevision:current._svReadRevision,
   lines:[{index:0,quantity:1,unitCost:orderKey==='order'?12:10,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(current.items[0])}]}));
 }
 const request=orderKey=>({operationId:'reverse-'+orderKey,orderKey,expectedHash:F.sourceDigest(b.ordenes[orderKey]),declaration:{
  kind:'incorrect-entry',reason:'Carga incorrecta',receiptIds:b.ordenes[orderKey].recepciones.map(r=>r.id),
  quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}});
 return {...x,b,request,cancel:body=>x.ports.sendIntent(body)};
}
test('dos OC, sólo el aporte anulado vuelve al presupuesto y cada acuse se recupera sin duplicar',async()=>{
 const {tree:t,b,f,cancel,request}=await two();
 const sale=()=>b.ventas.sale,stock=()=>b.inventario_operativo.product.general;
 a.equal(sale().costoTotal,22);a.equal(stock(),12);
 const other=structuredClone(b.ordenes.other),id=other.recepciones[0].id,op=Identity.path(id),origin=get(t,op),payments=structuredClone(b.pagos);
 const body=request('order');let captured;
 f.between(plan=>{captured=plan;});
 f.mode('lost');await a.rejects(cancel(body),/ACK lost/);
 a.equal(sale().costoTotal,17);a.equal(sale().margenPct,83);a.equal(stock(),11);a.equal(sale().compraEstado,'recepcion_parcial');
 a.deepEqual(b.ordenes.other,other);a.deepEqual(get(t,op),origin);
 a.deepEqual(captured.preconditions[op],origin);a.deepEqual(captured.preconditions['sisventas/ordenes/other'],other);
 a.ok(!Object.hasOwn(captured.patch,op));a.ok(!Object.hasOwn(captured.patch,'sisventas/ordenes/other'));
 a.ok(Object.keys(captured.preconditions).length<=64);
 const once=structuredClone(t);f.mode('ack');a.equal((await cancel(body)).status,'replay');a.deepEqual(t,once);
 await cancel(request('other'));a.equal(stock(),10);a.equal(sale().costoTotal,14);a.equal(sale().compraEstado,'preparacion');
 a.equal(f.writes,4);a.deepEqual(b.pagos,payments);a.equal(sale().comisionTotal,8);
 a.deepEqual(sale().ordenesCompraIds,['order','other']);a.equal(sale().recepcionesAplicadas,undefined);
});
test('otra OC sin ingreso mantiene ordenada',async()=>{
 const x=await two(false);await x.cancel(x.request('order'));
 a.equal(x.b.ventas.sale.compraEstado,'ordenada');a.equal(x.b.ventas.sale.costoTotal,14);
});
for(const what of ['sale','other','origin','refs'])test('cambio único antes de aplicar impide toda reversión '+what,async()=>{
 const {tree:t,b,f,cancel,request}=await two();let concurrent;
 f.between(plan=>{
  const path={sale:'sisventas/ventas/sale',other:'sisventas/ordenes/other',origin:Identity.path(b.ordenes.other.recepciones[0].id),
   refs:Object.keys(plan.preconditions).find(p=>p.includes('/refs/technical/')&&p.split('/').length===5)}[what];
  a.ok(Object.hasOwn(plan.preconditions,path));set(t,path,{...get(t,path),concurrent:true});concurrent=structuredClone(t);
 });
 await a.rejects(cancel(request('order')),{code:'SV_OC_RECEIPT_CONFLICT'});a.deepEqual(t,concurrent);a.equal(f.writes,2);
});
for(const what of ['missing','correction','unlisted','origin','ambiguous'])test('evidencia incompleta o corregida '+what,async()=>{
 const {tree:t,b,f,cancel,request}=await two();
 if(what==='missing')delete b.ordenes.other;
 if(what==='correction'){
  b.ordenes.other.conciliadoEn=222;
  const path='sisventas/ordenes/other';
  set(t,G.recordPath(path),G.image(path,b.ordenes.other));
 }
 if(what==='unlisted'){
  b.ventas.sale.ordenesCompraIds=['order'];
  const path='sisventas/ventas/sale';
  set(t,G.recordPath(path),G.image(path,b.ventas.sale));
 }
 if(what==='origin')set(t,Identity.path(b.ordenes.other.recepciones[0].id),null);
 if(what==='ambiguous')b.ventas.sale.ordenesCompraIds.push('other');
 const before=structuredClone(t);
 await a.rejects(cancel(request('order')),review);a.equal(f.attempts,2);a.deepEqual(t,before);
});
test('consumer conserva la segunda OC como condición de solo lectura y recupera el acuse',async t=>{
 const {tree,b,f,request,read}=await two();
 const {create}=require('../cotizador/purchase-receipt-internal-consumer-v4');
 let sent=0,resolved=0,ack;
 const client=create({Adapter,Projection,Joint,readFresh:read,now:()=>300,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),
  conditionalDriver:{
   async commit(r){
    sent++;
    const slot=Identity.path(b.ordenes.other.recepciones[0].id);
    a.deepEqual(r.preconditions[slot],get(tree,slot));
    a.ok(!Object.hasOwn(r.patch,slot));a.ok(!Object.hasOwn(r.patch,'sisventas/ordenes/other'));
    t.diagnostic('OLD '+Object.keys(r.preconditions).length+' destinos '+Object.keys(r.patch).length);
    a.ok(r.expiresAt>300);
    const result=await f.options.compareAndUpdate(r);
    ack={...result,actorUid:r.actorUid,cutId:r.cutId,fingerprint:r.fingerprint};
    throw Error('ACK lost');
   },
   async resolve(){resolved++;return ack}
  }});
 const body=request('order');
 a.equal((await client.annul(body)).status,'committed');
 a.equal((await client.annul(body)).status,'replay');
 a.equal(sent,1);a.equal(resolved,1);a.equal(b.ventas.sale.costoTotal,17);a.equal(b.inventario_operativo.product.general,11);
});
