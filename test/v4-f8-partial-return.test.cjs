'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Graph=require('../cotizador/sale-delete-target-index');
const Provider=require('../cotizador/local-admin-delete-sqlite-v4');
const Session=require('../js/core/stock-clean-ot-session.v1');

const {purchase,databaseURL,storage,connection}=require('./helpers/ot-approved-purchase.cjs');
async function blocked(t,get,actor,review){
 const originals=Object.fromEntries(Provider.roots.map(p=>[p,get(p)??{}]));
 const authority=()=>({...actor,impersonating:false,canDeleteSale:true,canDeleteOT:true,canDeleteClient:true,
  canReverseStock:true,canReversePurchase:true,canReversePayment:true});
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'f8-partial-'));
 const options={directory,authority,settlementEvidence:()=>({physicalReturn:get('sisventas/ordenes_trabajo/'+originals['sisventas/ventas'].s.otId+'/stockTransition')})};
 let db;
 t.after(()=>{
  db?.close();
  if(path.dirname(directory)===path.resolve(os.tmpdir())&&path.basename(directory).startsWith('f8-partial-'))fs.rmSync(directory,{recursive:true});
 });
 db=await Provider.open({...options,seed:{kind:'v4-fictional',originals}});
 const start=db.inspect(),target={scope:'venta',saleKey:'s'};
 a.deepEqual(start.raw,originals);
 await a.rejects(db.prepare(target),{code:'SV_SALE_DELETE_ACTIVITY'});
 await a.rejects(db.prepare(target,{reverseSales:['s']}),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
 // Una devolución física parcial no acredita reintegro al cliente ni devolución al proveedor.
 await a.rejects(db.prepareF8('s'),{code:'SV_LOCAL_DELETE_REVIEW',reason:review});
 a.deepEqual(db.inspect(),start);
 db.close();db=null;db=await Provider.open(options);
 a.deepEqual(db.inspect(),start);
}

for(const qty of [1,2])test('F8 · compra '+qty+'/2, instala una y devuelve una sin repetir tras perder acuse',async t=>{
 let {tree,otKey,uid}=await purchase(t,qty);
 const {actor,writes,isService,readFresh,joint,get,ot,read}=connection({readTree:()=>tree,writeTree:next=>{tree=next},otKey,uid});
 let memory=new Map();
 const open=()=>Session.create({sessionStorage:storage(memory),databaseURL,capture:()=>actor,current:x=>x===actor,
  readFresh,readConfirmed:key=>readFresh('sisventas/ordenes_trabajo/'+key),operationId:()=>crypto.randomUUID(),isService,update:a.fail,
  joint:async input=>{
   const result=await joint(input);
   if(input.kind==='returnReceived')throw Error('Acuse perdido después del commit');
   return result;
  }});
 const domains=['ventas','pagos','ordenes','listas_materiales','comisiones','gastos','ctaemp','cobros_grupos'];
 const money=()=>Object.fromEntries(domains.map(k=>[k,get('sisventas/'+k)]));
 const before=money();
 a.deepEqual([before.ventas.s.totalPagado,before.ventas.s.costoTotal],[242,40+2*qty]);
 const stock=(general,rev)=>{
  for(const prefix of ['sisventas/','sisventas/compras_resumen/']){
   const row=get(prefix+'inventario_operativo/p0');
   a.deepEqual([row.general,row.enCompra,row.stockFlowRevision],[general,2-qty,rev]);
   a.equal(Object.hasOwn(row,'reservado'),false);
  }
 };
 stock(qty,1);
 let session=open();
 const delivery=await session.save(read(),{entregas:[{index:0,qty:2}]},{kind:'delivery'});
 a.equal(delivery.confirmed,true);stock(0,2);
 const receipts=read().remitosEntrega;
 a.deepEqual(Object.keys(receipts),[writes[0]]);
 a.deepEqual(receipts[writes[0]].ajustesStock,qty===2?undefined:[{productoKey:'p0',disponible:1,regularizado:1,entregado:2,saldo:0,sinRegistro:false}]);
 const inventory=()=>[get('sisventas/inventario_operativo'),get('sisventas/compras_resumen/inventario_operativo')];
 const delivered=inventory(),draft=read();
 Object.assign(draft.materiales[0],{instalada:1,devueltaPendiente:1});
 a.equal((await session.save(read(),draft,{kind:'custody'})).confirmed,true);
 a.deepEqual(inventory(),delivered);a.equal(read().custodiaRendida,true);
 const classified=structuredClone(tree);
 await a.rejects(session.save(read(),{undoDelivery:writes[0]},{kind:'delivery'}),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(tree,classified);a.equal(memory.size,0);a.equal(writes.length,2);
 const pending=read(),returned=read();
 Object.assign(returned.materiales[0],{devueltaPendiente:0,devuelta:1});
 await a.rejects(session.save(pending,returned,{kind:'return'}),error=>{
  a.equal(error.code,'SV_STOCK_WRITE_UNCONFIRMED');
  a.equal(error.cause?.message,'Acuse perdido después del commit');
  a.equal(error.operationId,writes[2]);
  return true;
 });
 a.equal(memory.size,1);a.equal(writes.length,3);stock(1,3);
 tree=JSON.parse(JSON.stringify(tree));memory=new Map([...memory]);session=open();
 const after=structuredClone(tree);
 await a.rejects(session.prepare(read(),{kind:'return'}),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 const ack=await session.resolve(pending);
 a.deepEqual([ack.status,ack.confirmed,ack.operationId,memory.size],['committed',true,writes[2],0]);
 const row=ack.ot.materiales[0];
 a.deepEqual([row.entregada,row.instalada,row.devueltaPendiente,row.devuelta,ack.ot.custodiaRendida],[2,1,0,1,true]);
 a.deepEqual(ack.ot.remitosEntrega,receipts);
 a.deepEqual(ack.ot.stockTransition.kind,'returnReceived');
 a.equal(get('sisventas/inventario_operativo/p0/stockTransition/operationId'),ack.operationId);
 a.equal(get('sisventas/compras_resumen/inventario_operativo/p0/_svReadOperation'),ack.operationId);
 Graph.validateRecord(ot,get(ot),get(Graph.recordPath(ot)));
 a.deepEqual(get('sisventas/listados_resumen/ordenes_trabajo/'+otKey),require('../cotizador/record-list-model').summary('ordenes_trabajo',get(ot)));
 a.deepEqual(await session.resolve(read()),{status:'none'});
 await a.rejects(session.save(pending,returned,{kind:'return'}),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(tree,after);a.equal(writes.length,3);stock(1,3);a.deepEqual(money(),before);
 await blocked(t,get,actor,qty===1?'receipt':'custody-proof');
});
