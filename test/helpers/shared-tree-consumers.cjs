'use strict';
const assert=require('node:assert/strict');
const Stock=require('../../js/core/inventory-balance.v1');
const Accounts=require('../../js/core/client-account-reader.v1');
const History=require('../../js/core/client-history-reader.v1');
const Sales=require('../../js/core/commercial-pages-reader.v1');
const keys={productKey:'p0',saleKey:'s',clientKey:'c'};
const expected={initial:[0,2,40],receipt:[2,0,44],delivery:[0,0,44],undoDelivery:[2,0,44],annul:[0,0,40],clientAddress:[0,0,40],clientDelete:[0,0,40]};
function create({read}){
 const auth={},db={};
 const capture=()=>({uid:'u',svAccessVersion:1,role:'admin',auth,db,online:true,canReadAccounts:true,canReadClients:true,canReadPayments:true,
  allowedDomains:['ventas','pagos','ordenes_trabajo'],financialHistoryAccess:{ventas:true,pagos:true}});
 const query=async(path,{after,limit})=>Object.fromEntries(Object.entries(await read(path)||{})
   .filter(([k])=>!after||k>after).sort(([k],[l])=>k<l?-1:k>l?1:0).slice(0,limit));
 const sdk={ref:(_,path)=>path,get:async path=>{const value=await read(path);return {val:()=>value};}};
 const accounts=Accounts.create({capture,read,query}),history=History.create({capture,read,query}),sales=Sales.create({capture,sdk});
 async function inspect({productKey,saleKey,clientKey}=keys){
  const [stock,mirror,detail,source]=await Promise.all([
   read('sisventas/inventario_operativo/'+productKey),read('sisventas/compras_resumen/inventario_operativo/'+productKey),
   sales.detail('sales',saleKey),read('sv_client_history/v1/sources/ventas/'+saleKey)]);
  const view=record=>Stock.inspect({productKey,record,phase:'ready',complete:true});
  const balance=view(stock);
  assert.ok(balance.known);assert.deepEqual(view(mirror),balance);
  const {record,summary}=detail,id=source.row.accountId;
  assert.equal(record.clienteFbKey,clientKey);assert.equal(summary.clientRecordKey,clientKey);
  const [{account},invoices,payments,orders]=await Promise.all([accounts.account(id),...['ventas','pagos','ordenes_trabajo'].map(d=>history.page(id,d))]);
  assert.equal(account.identity.recordKey,clientKey);
  const one=page=>{assert.equal(page.totalRows,1);assert.equal(page.rows.length,1);return page.rows[0]};
  const invoice=one(invoices),payment=one(payments),order=one(orders);
  assert.equal(invoice.key,saleKey);assert.equal(invoice.addressKey,clientKey);
  assert.equal(payment.saleKey,saleKey);assert.equal(payment.key,'p');assert.equal(order.key,'ot');assert.equal(order.saleKey,saleKey);
  const cents=[record.total*100,record.totalPagado*100,(record.total-record.totalPagado)*100];
  assert.deepEqual(cents,[24200,24200,0]);
  for(const row of [summary,account,invoice,invoices.totals])assert.deepEqual([row.totalCents,row.paidCents,row.balanceCents],cents);
  assert.equal(account.paymentRecords,1);assert.equal(payment.receivedCents,cents[1]);
  assert.equal(record.items.length,1);const line=record.items[0];
  assert.deepEqual([line.pid,line.qty,line.punit],[productKey,2,100]);
  return {general:balance.general,enCompra:balance.enCompra,revision:balance.stockFlowRevision,
   cost:record.costoTotal??line.costoTotalCompra,lineCost:line.costoTotalCompra,cents,order:order.key,payment:payment.key};
 }
 return {inspect};
}
function fromTree(data){
 return create({read:async path=>structuredClone(path.split('/').reduce((obj,k)=>obj?.[k],data)??null)});
}
const phases=Object.keys(expected);
async function check(data,phase){
 const view=await fromTree(data).inspect();
 if(phase!=='initial')assert.equal(data.sisventas.ventas.s.costoTotal,view.cost);
 assert.deepEqual([view.general,view.enCompra,view.cost],expected[phase],phase);
 assert.equal(view.lineCost,view.cost);
 assert.equal(view.revision,Math.min(4,phases.indexOf(phase)));
 const raw=data.sisventas;
 if(phase==='clientAddress'||phase==='clientDelete'){
  assert.equal(raw.clientes.demoAddr.dir,'Nueva');
  assert.equal(raw.ordenes_trabajo.demoOrder.dir,'Nueva');
  assert.equal(raw.clientes.demoDelete!=null,phase==='clientAddress');
 }
 return view;
}
async function verifyStep(lab,phase,snapshot){
 assert.ok(Object.hasOwn(expected,phase),String(phase));
 const {data,revision}=snapshot??await lab.read();
 assert.ok(revision!=null);
 const view=await check(data,phase);
 const reload=await lab.read();
 assert.deepEqual(reload.revision,revision,'La revisión cambió al recargar');
 assert.deepEqual(await check(reload.data,phase),view);
 return view;
}
// El emisor conserva la propiedad del laboratorio. No se siembra ni se confirma aquí.
function createObserver(lab,{includeInitial=false}={}){
 const sequence=includeInitial?phases:phases.slice(1);
 const results=[],seen=new Set();
 async function observe(snapshot){
  const {purpose,operationId,revision}=snapshot;
  assert.ok(results.length<sequence.length);
  assert.equal(purpose,sequence[results.length]);
  if(purpose!=='initial')assert.ok(operationId&&!seen.has(operationId));
  if(results.length){
   assert.equal(revision,results.at(-1).revision+1);
  }
  const view=await verifyStep(lab,purpose,snapshot);
  seen.add(operationId);
  results.push({purpose,revision,view});
 }
 function finish(){
  assert.deepEqual(results.map(r=>r.purpose),sequence);
  return structuredClone(results);
 }
 return {observe,finish};
}
module.exports={create,fromTree,verifyStep,createObserver};
