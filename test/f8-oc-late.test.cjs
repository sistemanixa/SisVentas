'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('../cotizador/sale-financial-dependencies-model');
const DB=require('./helpers/oc-integral-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const {execute}=require('../cotizador/purchase-preparation-command-v4');
const sessionId='demo-pagos123',listKey='venta_s',sale='sisventas/ventas/s';
async function setup(t,paid=100,quantity=1){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,paid,sessionId);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oc-cycle-')),file=path.join(dir,'business.sqlite');
 const db=DB.open(file,initial),client=local(dir,true);
 t.after(()=>{client.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const current=()=>({uid:'u',role:'admin',permissionRevision:initial.sv_permisos.admin.indiceRevision,svAccessVersion:1,sessionId,cutId:'fixture-cut'});
 for(const [kind,body] of [['prepare-sale',{saleKey:'s'}],['save-materials',{listKey,decisions:[{index:0,include:true,existing:0,providerKey:'fixture',unitCost:20}]}],['confirm',{listKey}]]){
  const store=Store.open(file,DB.base);
  const input={...body,expectedHash:F.sourceDigest(db.point(kind==='prepare-sale'?sale:'sisventas/listas_materiales/'+listKey))};
  try{await execute({store,current,sessionId,command:{kind,operationId:'f8-fixture-'+kind,input}});}finally{store.close();}
  account(db.load(),paid);
 }
 a.equal(db.count(),3);
 const orderKey=db.point(sale).ordenesCompraIds[0],order=db.point('sisventas/ordenes/'+orderKey);
 const request={orderKey,expectedRevision:order._svReadRevision,lines:[{index:0,quantity,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]};
 return {db,file,client,request};
}
async function pay(file,db){
 const before=db.load();
 const f=require('./helpers/labor-ui-flow.cjs').createBackend({}, {coordinated:true,saleDeleteRelations:true});
 for(const k of Object.keys(f.state))delete f.state[k];
 Object.assign(f.state,structuredClone(before));
 const commands=require('../cotizador/payment-commands').createPaymentCommands({
  authorize:f.gateway.authorize,db:{ref:path=>({get:async()=>({val:()=>f.get(path)})})},store:f.store,guard:f.guard,enabled:true});
 const body={id:'late-payment-01',kind:'registrar',opciones:{grupoPago:'late-group-01',solicitudes:[
  {ventaFbKey:'s',pagoKey:'late',monto:42,pago:{fecha:'2026-11-05',usuario:'Demo',ts:Date.now()}}],montoTotal:42}};
 const actor={uid:'u',claims:{uid:'u',svAccessVersion:1}};
 await commands.execute(actor,body);
 await commands.execute(actor,body);
 a.equal(f.commits.length,1);
 const peer=Store.open(file,DB.base);
 try{peer.atomic(tx=>{
  for(const p of Object.keys(before))a.deepEqual(tx.read(p),before[p]);
  for(const [p,v] of Object.entries(f.commits[0]))tx.write(p,v);
 });}finally{peer.close();}
}
for(const kind of ['receipt','annul'])test('F8 late payment before '+kind+' commit',async t=>{
 const {db,file,client,request}=await setup(t);
 const identity={uid:'u',claims:{uid:'u',svAccessVersion:1}},current=()=>true;
 const databaseId=DB.base,cutId='fixture-cut',operationId=kind+'Late01';
 let sends=0,after,prior;
 const port=db.connect({identity,databaseId,cutId,current,coordinatedSession:sessionId,beforeApply:async()=>{
  if(kind==="annul"&&sends===1)return;
  prior=db.load();await pay(file,db);after=db.load();
 }});
 const readFresh=async p=>db.point(p);
 const joint=require('../js/core/v4/receipt-joint').client(intent=>{
  sends++;return port.send('receipt',JSON.parse(JSON.stringify(intent)));
 },q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current,actor:identity,cutId});
 const adapter=require('../js/core/purchase-order-receipt-adapter.v1').create({databaseId,cutId,current,capture:()=>identity,
  operationId:()=>kind==="receipt"?operationId:"receiptPrior01",readFresh,...joint,canReceive:current,pendingStorage:client.pendingStorage,
  projectSale:require('../js/core/purchase-order-sale-projection.v1').create()});
 const handle=await adapter.prepare(request);
 let operation;
 if(kind==='receipt')operation=adapter.commit(handle);
 else{
  await adapter.commit(handle);
  const {orderKey}=request,order=db.point('sisventas/ordenes/'+orderKey);
  const session=require('../js/core/v4/receipt-annul-session').create({databaseId,cutId,current,capture:()=>identity,
   operationId:()=>operationId,readFresh,storage:client.pendingStorage,sendIntent:intent=>{
    sends++;return port.send('annul',JSON.parse(JSON.stringify(intent)));
   }});
  operation=session.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
   kind:'incorrect-entry',reason:'Ingreso erróneo de ensayo',receiptIds:order.recepciones.map(e=>e.id),
   quantities:[{index:0,quantity:1}],custody:'none-affected',priorEffect:'not-reversed'}});
 }
 await a.rejects(operation,e=>{
  t.diagnostic(JSON.stringify([e.code,e.cause?.code,e.cause?.message,!!client.pending()]));
  return kind==='receipt'?e.code==='SV_STOCK_WRITE_REJECTED'&&e.cause?.code==='VALIDATION_FAILED':e.code==='SV_OC_RECEIPT_CONFLICT';
 });
 a.ok(after);
 a.deepEqual(db.load(),after);
 a.equal(db.one(operationId),null);
 a.equal(sends,kind==='receipt'?1:2);
 const s=after.sisventas;
 a.equal(s.ventas.s.totalPagado,142);
 a.equal(after.sv_client_history.v1.sources.ventas.s.row.balanceCents,10000);
 a.equal(after.sv_sale_financial_dependencies.v1.sales.s.sourceHash,F.sourceDigest(s.ventas.s));
 a.equal(s.inventario_operativo.p0.general,kind==='receipt'?0:1);
 a.equal(client.pending(),undefined);
 a.deepEqual(s.ventas.s.items,prior.sisventas.ventas.s.items);
 a.equal(s.ventas.s.costoTotal,prior.sisventas.ventas.s.costoTotal);
 a.equal(s.ventas.s.items[0].costoTotalCompra,kind==='receipt'?40:42);
 for(const k of ['ordenes','inventario_operativo','compras_resumen','ordenes_trabajo'])a.deepEqual(s[k],prior.sisventas[k]);
 a.deepEqual(after.sv_purchase_receipt_origins,prior.sv_purchase_receipt_origins);
 a.equal(after.sv_sale_payment_history.v1.current.s.complete,false);
 a.deepEqual(Object.keys(s.pagos).sort(),['late','p']);
 a.ok(after.sv_labor_receipts['late-payment-01']);
 for(const row of Object.values(after.sv_client_accounts.v1.totals))a.equal(row.balanceCents,10000);
 a.equal(after.sv_commercial_pages.v1.records.sales.s.balanceCents,10000);
});
