'use strict';

const {isDeepStrictEqual}=require('node:util');
const Delivery=require('./ot-delivery-model');
const {quantitySum}=require('./commercial-models/commercial-money.v1.js');

const add=(...amounts)=>quantitySum(amounts);
const fail=()=>Object.assign(Error('El movimiento físico no tiene respaldo inequívoco para revertirlo.'),{
 statusCode:409,code:'SV_SALE_DELETE_STOCK_REVIEW'
});
function quantity(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw fail();
 return value;
}

// Commercial descriptors are not physical activity. Inspect their complete
// shape before projecting them out of the temporary pristine-state proof.
// Originals are never normalized or rewritten by this check.
const commercialFields=new Set(['costoCapturadoEn','costoOrigen','costoTotalCompra','costoUnitarioCompra','costoUnitarioPresupuestado','costoVersion','disc','esManoDeObra','garantiaConfig','garantiaLinea','imagenUrl','orden','pid','productoFbKey','punit','qty','sub']);
function commercialValue(value,depth=0){
 if(depth>8)return false;
 if(value==null||typeof value==='string'||typeof value==='boolean')return true;
 if(typeof value==='number')return Number.isFinite(value);
 if(typeof value!=='object')return false;
 if(!Array.isArray(value)&&![Object.prototype,null].includes(Object.getPrototypeOf(value)))return false;
 return Object.entries(value).every(([field,entry])=>!/(?:material|custodia|stock|rendicion|remito|inventar|entreg|instal|devol|devuelt|consum|reserv|recibid|recepci|danad|faltante|enTecnico|delivery|physical|fisic|receipt|return|ledger|movement)/i.test(field.normalize('NFD').replace(/[\u0300-\u036f]/g,''))&&commercialValue(entry,depth+1));
}
function projectCommercialDescriptors(row){
 for(const field of commercialFields){
  if(!Object.hasOwn(row,field))continue;
  if(!commercialValue(row[field])||field==='qty'&&(typeof row.qty!=='number'||row.qty!==row.vendida)||field==='productoFbKey'&&row.productoFbKey!==row.productoKey)throw fail();
  delete row[field];
 }
}

// Undo only a delivery receipt that has not been installed, returned or
// adjusted. The caller must prove that this is the sole OT for the allocation
// and commit the original inventory comparison with the sale deletion.
function reverseDelivery({inventory,productKey,otKey,saleKey,rows,operations}){
 const next=structuredClone(inventory);
 const own=next?.asignaciones?.[saleKey];
 if(!own||!rows.length||Object.hasOwn(next,'stockFlowRevision'))throw fail();
 const receipts=new Map();
 for(const {row,index} of rows){
  const id=row.stockRegistro,receipt=next.rendicionesOT?.[id];
  if(!/^[a-f0-9]{64}$/.test(id||'')||receipts.has(id)||!receipt||
     receipt.ot!==otKey||receipt.venta!==saleKey||receipt.fila!==String(index)||
     receipt.revision!==row.stockRevision||receipt.instalada!==0||
     quantity(receipt.recibidas??0)!==0||quantity(receipt.enReserva)!==quantity(row.entregada)||
     quantity(row.instalada??0)!==0||quantity(row.devuelta??0)!==0||
     quantity(row.devueltaPendiente??0)!==0||quantity(row.danada??0)!==0||
     quantity(row.faltante??0)!==0)throw fail();
  receipts.set(id,{receipt,observed:new Set()});
 }
 for(const [id,receipt] of Object.entries(next.rendicionesOT||{})){
  if(receipt.venta===saleKey&&!receipts.has(id))throw fail();
 }
 let regularized=0;
 for(const [operation,entries] of Object.entries(next.confirmacionesOT||{})){
  for(const [key,entry] of Object.entries(entries||{})){
   if(!entry||!receipts.has(entry.receipt))continue;
   const tracked=receipts.get(entry.receipt);
   if(Object.hasOwn(entry,'undoHash')||entry.ot!==otKey||entry.venta!==saleKey||entry.producto!==productKey||
      entry.fila!==tracked.receipt.fila||entry.kind!=='delivery'||
      (operations&&!operations.get(operation)?.has(Number(entry.fila)))||
      entry.stockDiscrepancy||!Number.isSafeInteger(entry.revision)||entry.revision<1||
      entry.revision>tracked.receipt.revision||tracked.observed.has(entry.revision))throw fail();
   tracked.observed.add(entry.revision);
   const units=quantity(entry.regularization);
   const adjustment=next.regularizacionesOT?.[operation]?.[key];
   // Physical confirmation writes an exact copy only for a positive shortage.
   // Reject conflicting attribution even if receipt and units happen to match.
   if(units>0?!isDeepStrictEqual(adjustment,entry):adjustment!==undefined)throw fail();
   regularized=add(regularized,units);
   if(units>0)delete next.regularizacionesOT[operation][key];
   delete entries[key];
  }
 }
 // Remaining entries may belong to other orders, never to this reversal.
 for(const entries of Object.values(next.regularizacionesOT||{})){
  for(const adjustment of Object.values(entries||{})){
   if(adjustment&&(receipts.has(adjustment.receipt)||adjustment.ot===otKey||adjustment.venta===saleKey))throw fail();
  }
 }
 let backed=0;
 for(const [id,{receipt,observed}] of receipts){
  if(observed.size!==receipt.revision)throw fail();
  backed=add(backed,quantity(receipt.enReserva));
  delete next.rendicionesOT[id];
 }
 const reserved=quantity(own.reservado);
 const assigned=add(...Object.values(next.asignaciones).map(a=>quantity(a.reservado??0)));
 if(quantity(own.consumido??0)!==0||regularized>backed||backed!==reserved||
    assigned>quantity(next.reservado))throw fail();
 next.general=add(quantity(next.general),reserved,-regularized);
 next.reservado=add(next.reservado,-reserved);
 delete next.asignaciones[saleKey];
 for(const field of ['confirmacionesOT','regularizacionesOT']){
  for(const [operation,entries] of Object.entries(next[field]||{})){
   if(Object.values(entries||{}).every(entry=>entry==null))delete next[field][operation];
  }
 }
 return {inventory:next,released:add(reserved,-regularized),regularized};
}


async function prepare({read,saleKey,orders,assertPristine}){
 const candidates=Object.entries(orders).filter(([,order])=>Object.keys(order.remitosEntrega||{}).length);
 if(!candidates.some(([,order])=>Object.values(order.remitosEntrega).some(receipt=>Array.isArray(receipt?.items)&&receipt.items.length)))return {verified:new Set(),inventory:{},patch:{}};
 if(candidates.length!==1||Object.keys(orders).length!==1)throw fail();
 const [[otKey,order]]=candidates;
 if(order.ventaFbKey!==saleKey||!Array.isArray(order.materiales)||order.items!=null||
    order.custodiaIniciada!==true||order.custodiaRendida!==false)throw fail();
 const byRow=new Map(),operations=new Map();
 for(const [id,receipt] of Object.entries(order.remitosEntrega)){
  if(!Delivery.key(id)||receipt.id!==id||receipt.otId!==order.id||
     !Array.isArray(receipt.items)||!receipt.items.length)throw fail();
  const indexes=new Set();
  for(const item of receipt.items){
   const row=order.materiales[item.index],units=quantity(item.cantidad);
   if(!Number.isSafeInteger(item.index)||indexes.has(item.index)||!row||!units||
      item.ventaFbKey!==saleKey||item.productoKey!==row.productoKey)throw fail();
   indexes.add(item.index);
   byRow.set(item.index,add(byRow.get(item.index)||0,units));
  }
  operations.set(id,indexes);
 }
 const groups=new Map(),stripped=structuredClone(order);
 for(const field of ['remitosEntrega','custodiaIniciada','custodiaRendida','custodiaTecnico'])delete stripped[field];
 const deliveryAudit=new Set();
 stripped.audit=Object.values(order.audit||{}).filter(event=>{
  if(event?.tipo!=='entrega_materiales')return true;
  if(!operations.has(event.operationId)||deliveryAudit.has(event.operationId))throw fail();
  deliveryAudit.add(event.operationId);
  return false;
 });
 if(deliveryAudit.size!==operations.size)throw fail();
 for(const [index,row] of order.materiales.entries()){
  const clean=stripped.materiales[index];
  projectCommercialDescriptors(clean);
  const delivered=quantity(row.entregada);
  if(delivered!==(byRow.get(index)||0))throw fail();
  if(!delivered)continue;
  if(!Delivery.key(row.productoKey)||row.custodiaActiva!==true||row.custodiaClasificada!==false||
     row.destinoVenta==='nueva'||row.stockPendiente!==false)throw fail();
  const rows=groups.get(row.productoKey)||[];
  rows.push({index,row});
  groups.set(row.productoKey,rows);
  for(const field of ['stockRegistro','stockRevision','stockPendiente','entregadoEn','entregadoPor','entregadoA'])delete clean[field];
  clean.entregada=0;
  clean.custodiaActiva=false;
 }
 // A sealed one-line delivery must satisfy the same witness as OT undo.
 // Only its validated copy may lose undoHash for the regularization comparison.
 const sealed=Object.hasOwn(order,'deshacerEntrega');
 let verified;
 if(sealed){
  if(operations.size!==1||groups.size!==1)throw fail();
  const [productKey]=groups.keys(),[id]=operations.keys();
  const original=await read('sisventas/inventario_operativo/'+productKey);
  try{
   const {inv,proof,item,delta}=require('./ot-delivery').verifyUndoStock(order,{[productKey]:original},id,otKey);
   if(item.productoKey!==productKey||delta!==item.cantidad||
      !isDeepStrictEqual(Object.keys(proof).sort(),['adjustment','after','assignment','receipt','row','transfer']))throw fail();
   verified={original,inv,transfer:quantity(proof.transfer),adjustment:quantity(proof.adjustment)};
  }catch{throw fail();}
  delete stripped.deshacerEntrega;
 }
 assertPristine(stripped);
 const inventory={},patch={};
 for(const [productKey,rows] of groups){
  const path='sisventas/inventario_operativo/'+productKey;
  const original=verified?verified.original:await read(path);
  const result=reverseDelivery({inventory:verified?verified.inv:original,productKey,otKey,saleKey,rows,operations});
  if(verified&&(verified.transfer!==result.released||verified.adjustment!==result.regularized))throw fail();
  inventory[path]=original;
  patch[path]=result.inventory;
 }
 return {verified:new Set([otKey]),inventory,patch};
}
module.exports={reverseDelivery,prepare,projectCommercialDescriptors};
