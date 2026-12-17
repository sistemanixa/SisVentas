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
   if(!entry||!receipts.has(entry.receipt)){
    if(entry&&(entry.venta===saleKey||entry.ot===otKey))throw fail();
    continue;
   }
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


// Previously undone deliveries can appear before the active receipts.
// Compare its exact pair only in the temporary activity proof, never add it to the refund.
function priorUndo(audit,order,saleKey,operations){
 const closed=new Set(),ids=new Set();
 let last=-1,index,product;
 for(const [pos,event] of audit.entries()){
  if(event?.tipo!=='entrega_deshecha')continue;
  const r=event.remito,item=r?.items?.[0];
  const first=audit[pos-1],row=order.materiales[item?.index];
  if(!Delivery.key(r?.id)||!Delivery.key(event.operationId)||r.id===event.operationId||
     operations.has(r.id)||operations.has(event.operationId)||r.otId!==order.id||
     !Array.isArray(r.items)||r.items.length!==1||!Number.isSafeInteger(item?.index)||!row||
     item.ventaFbKey!==saleKey||item.productoKey!==row.productoKey||
     !quantity(item.cantidad)||add(quantity(event.reintegro),quantity(event.ajusteAnulado))!==item.cantidad||
     first?.tipo!=='entrega_materiales'||first.operationId!==r.id||first.actorUid!==r.entregadoPorUid||
     !Number.isSafeInteger(event.fecha)||!Number.isSafeInteger(r.fecha)||!Delivery.key(r.entregadoPorUid)||
     !isDeepStrictEqual(Object.keys(first).sort(),['accion','actorUid','fecha','operationId','tipo'])||
     first.fecha!==r.fecha||event.fecha<r.fecha||!Delivery.key(event.actorUid)||
     ids.has(r.id)||ids.has(event.operationId)||!Delivery.key(item.productoKey)||
     index!==undefined&&(item.index!==index||item.productoKey!==product)||
     r.numero!=='RE-'+order.id+'-'+(ids.size/2+1)||event.accion!=='Entrega anulada · '+r.numero||
     first.accion!=='Entrega parcial registrada · '+r.numero||item.cantidad>row.vendida||
     !isDeepStrictEqual(Object.keys(r).sort(),['cliente','entregadoPor','entregadoPorUid','fecha','id','items','numero','otId','tecnico'])||
     !isDeepStrictEqual(Object.keys(item).sort(),['adicional','cantidad','codigo','descripcion','index','productoKey','unidad','ventaFbKey'])||
     !isDeepStrictEqual(Object.keys(event).sort(),['accion','actorUid','ajusteAnulado','fecha','operationId','reintegro','remito','tipo']))throw fail();
  closed.add(first);closed.add(event);ids.add(r.id);ids.add(event.operationId);
  index=item.index;product=item.productoKey;last=pos;
 }
 if(!closed.size)return null;
 if(audit.some((e,i)=>!closed.has(e)&&(ids.has(e?.operationId)||i<last&&e?.tipo==='entrega_materiales')))throw fail();
 return {closed,ids,product,index,last};
}

// Already undone operations never generate another stock movement. Verify
// their original guard receipts and the current inventory before excluding
// the matched audit pairs from the temporary pristine check.
async function verifyHistory(read,undo,otKey,inventory){
 for(const e of undo.closed){
  const key='sv_labor_receipts/'+e.operationId,proof=await read(key),r=proof?.result;
  if(proof?.actorUid!==e.actorUid||r?.committed!==true||r.ok!==true||r.otKey!==otKey||
     r.operationId!==e.operationId||r.receiptId!==e.operationId||!/^[a-f0-9]{64}$/.test(proof.digest))throw fail();
  inventory[key]=proof;
 }
}
async function cleared({read,saleKey,orders,assertPristine}){
 const candidates=Object.entries(orders).filter(([,o])=>Object.values(o.audit||{}).some(e=>e?.tipo==='entrega_deshecha'));
 if(!candidates.length)return {verified:new Set(),inventory:{},patch:{}};
 if(candidates.length!==1||Object.keys(orders).length!==1)throw fail();
 const [[otKey,order]]=candidates;
 if(!Delivery.key(otKey)||!Array.isArray(order.materiales)||order.ventaFbKey!==saleKey||order.items!=null||order.remitosEntrega!=null||
    order.custodiaIniciada!==false||order.custodiaRendida!==false)throw fail();
 const audit=Object.values(order.audit),undo=priorUndo(audit,order,saleKey,new Map());
 const last=audit[undo.last].operationId,path='sisventas/inventario_operativo/'+undo.product;
 const inv=await read(path);
 if(!inv||inv._svReadOperation!==last||order._svListOperation!==last||Object.hasOwn(inv,'stockFlowRevision')||
    inv.asignaciones?.[saleKey]!=null||Object.values(inv.rendicionesOT||{}).some(e=>e?.ot===otKey||e?.venta===saleKey))throw fail();
 quantity(inv.general);
 for(const map of [inv.confirmacionesOT,inv.regularizacionesOT]){
  for(const [id,rows]of Object.entries(map||{})){
   if(undo.ids.has(id)||Object.values(rows||{}).some(e=>e?.ot===otKey||e?.venta===saleKey))throw fail();
  }
 }
 const view={...order,audit:audit.filter(e=>!undo.closed.has(e))};
 assertPristine(view);
 const inventory={[path]:inv};
 await verifyHistory(read,undo,otKey,inventory);
 return {verified:new Set([otKey]),inventory,patch:{}};
}

// A second delivery clears the single-remito proof on the OT. Reconstruct
// the first sealed snapshot privately, using consecutive deliveries of a single row.
function partialStock(order,otKey,saleKey,original,ids,rows){
 if(rows.length!==1||ids.length<2||!['pendiente','en_curso','en_proceso','asignada'].includes(order.estado)||
    order.eliminado||order._svListOperation!==ids.at(-1)||original?._svReadOperation!==ids.at(-1))throw fail();
 const {index,row}=rows[0],p=row.productoKey,key='r'+index;
 const inv=structuredClone(original),prior=structuredClone(original);
 const {confirmationSignature}=require('./ot-physical-confirmation-model');
 let total=0;
 const chain=ids.map((id,i)=>{
  const r=order.remitosEntrega[id],item=r.items[0],entry=inv.confirmacionesOT[id][key];
  const end=add(total,item.cantidad);
  if(r.items.length!==1||item.index!==index||entry.revision!==i+1||entry.receipt!==row.stockRegistro||
     entry.autor!==r.entregadoPorUid||entry.nombre!==r.entregadoPor||entry.fecha!==r.fecha||
     entry.signature!==confirmationSignature('delivery',[otKey,String(index),p,saleKey],total,end,0,0,0,entry.autor)||
     quantity(entry.regularization)>item.cantidad||Object.keys(inv.confirmacionesOT[id]).length!==1)throw fail();
  total=end;
  return {r,entry,qty:item.cantidad,net:add(item.cantidad,-entry.regularization)};
 });
 const one=chain[0],last=chain.at(-1);
 if(row.stockRevision!==chain.length||row.entregada!==total||row.entregadoEn!==last.r.fecha||
    row.entregadoPor!==last.r.entregadoPor||row.entregadoA!==last.r.tecnico)throw fail();
 let transfer=one.net,adjustment=one.entry.regularization;
 // Walk backwards to the sealed balance. A shortage is possible only
 // when that delivery exhausted general stock, including at intermediate steps.
 for(let i=chain.length-1;i>0;i--){
  const {entry,net,qty}=chain[i],id=ids[i];
  if(entry.regularization>0&&prior.general!==0)throw fail();
  delete prior.confirmacionesOT[id];
  if(prior.regularizacionesOT){
   if(Object.keys(prior.regularizacionesOT[id]||{}).some(k=>k!==key))throw fail();
   delete prior.regularizacionesOT[id];
  }
  prior.general=add(prior.general,net);
  prior.reservado=add(prior.reservado,-qty);
  prior.asignaciones[saleKey].reservado=add(prior.asignaciones[saleKey].reservado,-qty);
  transfer=add(transfer,net);
  adjustment=add(adjustment,entry.regularization);
 }
 if(one.entry.regularization>0&&prior.general!==0)throw fail();
 delete prior.confirmacionesOT[ids[0]][key].undoHash;
 if(prior.regularizacionesOT&&!Object.keys(prior.regularizacionesOT).length)delete prior.regularizacionesOT;
 Object.assign(prior.rendicionesOT[row.stockRegistro],{revision:1,enReserva:one.qty});
 const firstRow={...row,entregada:one.qty,stockRevision:1,entregadoEn:one.r.fecha,
  entregadoPor:one.r.entregadoPor,entregadoA:one.r.tecnico};
 const {undoProof}=require('./ot-delivery'),{digest}=require('./labor-guard');
 // The original seal commits the prior assignment-presence bit. Demand exactly one match.
 const matched=[false,true].filter(bit=>digest(undoProof(one.net,one.entry.regularization,bit,prior,firstRow,one.r))===one.entry.undoHash);
 if(matched.length!==1)throw fail();
 delete one.entry.undoHash;
 return {original,inv,transfer,adjustment};
}

async function prepare({read,saleKey,orders,assertPristine}){
 const candidates=Object.entries(orders).filter(([,order])=>Object.keys(order.remitosEntrega||{}).length);
 if(!candidates.some(([,order])=>Object.values(order.remitosEntrega).some(receipt=>Array.isArray(receipt?.items)&&receipt.items.length)))return cleared({read,saleKey,orders,assertPristine});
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
 const audit=Object.values(order.audit||{}),undo=priorUndo(audit,order,saleKey,operations);
 stripped.audit=audit.filter(event=>{
  if(undo?.closed.has(event))return false;
  if(event?.tipo!=='entrega_materiales')return true;
  if(!operations.has(event.operationId)||deliveryAudit.has(event.operationId))throw fail();
  if(undo||operations.size>=2&&byRow.size===1){
   const r=order.remitosEntrega[event.operationId];
   if(event.actorUid!==r.entregadoPorUid||event.fecha!==r.fecha||undo&&r.items[0].index!==undo.index)throw fail();
  }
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
 if(operations.size>=2&&groups.size===1&&byRow.size===1){
  const [[productKey,rows]]=groups;
  const original=await read('sisventas/inventario_operativo/'+productKey);
  try{verified=partialStock(order,otKey,saleKey,original,[...deliveryAudit],rows);}catch{throw fail();}
 }
 if(undo){
  if(!verified||!groups.has(undo.product)||!byRow.has(undo.index))throw fail();
  for(const id of undo.ids){
   if(verified.original.confirmacionesOT?.[id]||verified.original.regularizacionesOT?.[id])throw fail();
  }
 }
 assertPristine(stripped);
 const inventory={},patch={};
 if(undo)await verifyHistory(read,undo,otKey,inventory);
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
module.exports={reverseDelivery,prepare,cleared,projectCommercialDescriptors};
