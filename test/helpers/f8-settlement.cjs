'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Provider=require('../../cotizador/local-admin-delete-sqlite-v4');
const {digest}=require('../../cotizador/labor-guard');
async function verify(t,b,images){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'f8-settlement-'));
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,b.get(k)??{}]));
 originals['sisventas/ventas'].other={id:'V-9998',total:48,clienteFbKey:'c',responsableUid:'u'};
 originals['sisventas/pagos'].otherPay={ventaFbKey:'other',ventaId:'V-9998',monto:48};
 const actor={uid:'u',role:'admin',impersonating:false,permissionRevision:1,canDeleteSale:true,canDeleteOT:true,canDeleteClient:true,
  canReverseStock:true,canReversePurchase:true,canReversePayment:true};
 let evidence,hook=()=>{};
 const options={directory,authority:()=>actor,settlementEvidence:()=>evidence,checkpoint:stage=>hook(stage)};
 const handles=new Set();
 async function open(seed){
  const db=await Provider.open({...options,seed});
  handles.add(db);return db;
 }
 function close(db){db.close();handles.delete(db);}
 t.after(()=>{
  for(const h of handles)h.close();
  if(path.dirname(directory)===path.resolve(os.tmpdir())&&path.basename(directory).startsWith('f8-settlement-'))fs.rmSync(directory,{recursive:true});
 });
 const db=await open({kind:'v4-fictional',originals});
 const start=db.inspect(),saleKey='s',finalSale=originals['sisventas/ventas'].s,otKey=finalSale.otId;
 const orderKey=finalSale.ordenesCompraIds[0],finalOrder=originals['sisventas/ordenes'][orderKey];
 const finalList=originals['sisventas/listas_materiales'][finalSale.listaMaterialesId],finalOT=originals['sisventas/ordenes_trabajo'][otKey];
 const finalPayment=originals['sisventas/pagos'].p,finalStock=originals['sisventas/inventario_operativo'].p0;
 const event={sourceHash:digest(originals),saleKey,uid:'warehouse',confirmed:true};
 const recovery={...event,kind:'returned-from-installation',id:'event1',otKey,remito:Object.keys(finalOT.remitosEntrega)[0],
  custody:finalOT.stockTransition.operationId,sku:'p0',qty:2,condition:'intact'};
 const supplier={...event,kind:'supplier-return',id:'event2',receipt:finalOrder.recepciones[0].id,orderKey,sku:'p0',qty:2,
  provider:finalOrder.proveedorKey,amount:44,currency:'ARS',recovery:'event1'};
 const refund={...event,kind:'customer-refund',id:'event3',uid:'cashier',paymentKey:'p',amount:242,currency:'ARS'};
 const proof={kind:'v4-fictional',databaseId:start.databaseId,cutId:start.cutId,sourceHash:event.sourceHash,saleKey,
  ...images,finalSale,finalStock,finalOrder,finalList,finalOT,finalPayment,recovery,supplier,refund};
 await a.rejects(db.prepareF8(saleKey),{reason:'settlement-evidence'});
 await a.rejects(db.prepare({scope:'venta',saleKey}),{code:'SV_SALE_DELETE_ACTIVITY'});
 for(const change of [p=>delete p.recovery,p=>p.supplier.qty--,p=>p.refund.amount--,p=>p.received.general++,p=>p.delivered.stockTransition.kind='custody']){
  evidence=structuredClone(proof);change(evidence);
  await a.rejects(db.prepareF8(saleKey));
  a.deepEqual(db.inspect(),start);
 }
 evidence=structuredClone(proof);
 const rawReserved=structuredClone(originals);
 rawReserved['sisventas/ventas'].s.stockExistenteReservado=true;
 const reserved=structuredClone(proof);
 reserved.finalSale=rawReserved['sisventas/ventas'].s;
 reserved.sourceHash=digest(rawReserved);
 for(const e of [reserved.recovery,reserved.refund,reserved.supplier])e.sourceHash=reserved.sourceHash;
 const operation={actor,target:{scope:'venta',saleKey},reverseSales:[],cutId:start.cutId,databaseId:start.databaseId,
  id:require('node:crypto').randomUUID(),at:Date.now()};
 await a.rejects(require('../../cotizador/f8-reconciliation-trial-v4').compensation({...start,raw:rawReserved},operation,reserved),
  {code:'SV_SALE_DELETE_ACTIVITY'});
 const ticket=await db.prepareF8(saleKey);
 const other=await open(),parallel=await other.prepareF8(saleKey);
 hook=stage=>{if(stage==='staged')throw Error('abort fixture');};
 await a.rejects(db.confirm(ticket),/abort fixture/);
 a.deepEqual(db.inspect(),start);
 hook=stage=>{if(stage==='receipt')actor.canReversePurchase=false;};
 await a.rejects(db.confirm(ticket),{reason:'settlement-authority'});
 actor.canReversePurchase=true;a.deepEqual(db.inspect(),start);
 hook=stage=>{if(stage==='planned')evidence.refund.confirmed=false;};
 await a.rejects(db.confirm(ticket),{reason:'settlement-changed'});
 evidence=structuredClone(proof);a.deepEqual(db.inspect(),start);
 hook=stage=>{if(stage==='committed')throw Error('lost ack');};
 const race=await Promise.allSettled([db.confirm(ticket),other.confirm(parallel)]);
 a.equal(race.filter(r=>r.reason?.reason==='stale'||r.value?.status==='stale').length,1);
 a.equal(race.filter(r=>r.reason?.message==='lost ack').length,1);
 const [winner,loser]=db.status(ticket).status==='committed'?[ticket,parallel]:[parallel,ticket];
 close(db);close(other);hook=()=>{};
 const reload=await open(),ack=reload.status(winner);
 a.equal(ack.status,'committed');
 a.equal(reload.status(loser).status,'stale');
 a.deepEqual(await reload.confirm(winner),ack);
 a.equal(ack.receipt.archive.net,0);
 a.deepEqual(ack.receipt.archive,winner.archive);
 a.deepEqual(reload.archiveF8(winner),proof);
 a.throws(()=>reload.archiveF8(loser));
 actor.canReversePayment=false;
 a.throws(()=>reload.archiveF8(winner));
 actor.canReversePayment=true;
 const result=reload.inspect(),raw=result.raw;
 a.equal(raw['sisventas/ventas'].s,undefined);a.equal(raw['sisventas/pagos'].p,undefined);
 a.equal(raw['sisventas/ordenes'][orderKey],undefined);
 a.equal(raw['sisventas/listas_materiales'][finalSale.listaMaterialesId],undefined);
 a.deepEqual(raw['sisventas/ordenes_trabajo'][otKey],{...finalOT,eliminado:true});
 a.deepEqual(raw['sisventas/inventario_operativo'],originals['sisventas/inventario_operativo']);
 a.deepEqual(raw['sisventas/ventas'].other,originals['sisventas/ventas'].other);
 a.deepEqual(raw['sisventas/pagos'].otherPay,originals['sisventas/pagos'].otherPay);
 a.deepEqual(result.views,await require('../../cotizador/local-admin-delete-plan-v4').project(raw));
 await a.rejects(reload.restore({id:winner.id,receiptHash:ack.receipt.hash}),{reason:'settlement-physical'});
}
module.exports={verify};
