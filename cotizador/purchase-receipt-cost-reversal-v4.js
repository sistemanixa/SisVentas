'use strict';
// Pure OLD -> proposed sale. The host pins the sale, all linked orders and
// active origins and commits revisions, reversals and projections together.
const Costs=require('./commercial-models/purchase-receipt-costs.v1');
const Money=require('./commercial-models/commercial-money.v1');
const Identity=require('./purchase-receipt-identity-v4');
const key=x=>typeof x==='string' && /^[-A-Za-z0-9_]{1,160}$/.test(x) && !['constructor','__proto__','prototype'].includes(x);
const amount=x=>Number.isFinite(x)&&x>=0;
const check=ok=>{if(!ok)throw Error('review');};
const validMap=x=>x && typeof x==='object' && !Array.isArray(x);
const sameKeys=(map,ids)=>validMap(map)&&Object.keys(map).length===ids.length&&ids.every(id=>key(id)&&Object.hasOwn(map,id));
const facts=['cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','proveedorCompraReal','proveedorCompraRealKey'];
function replay(item,events){
 const qty=Costs.quantity(item),unit=item.costoUnitarioPresupuestado,total=item.costoTotalPresupuestado;
 check(!item.comisionCostoHistoricoPendiente&&!item.correccionMaterialId);
 check(amount(unit)&&amount(total)&&amount(item.costoUnitarioAntesPreparacion));
 const p=item.preparacionCompra;
 if(p){
  check([p.cantidadStock,p.cantidadComprar,p.costoStockUnitario,p.costoCompraUnitario].every(amount));
  check(Money.quantitySum([p.cantidadStock,p.cantidadComprar])===qty);
  check(p.cantidadStock*p.costoStockUnitario+p.cantidadComprar*p.costoCompraUnitario===total);
 }else check(Money.product(qty,unit)===Money.amount(total));
 let next=structuredClone(item);
 for(const name of facts)delete next[name];
 next.costoTotalCompra=Money.amount(total);
 next.costoUnitarioCompra=unit;
 for(const {line,row} of events){
  next=Costs.apply(next,row,{qty:line.cantidad,costoUnitarioReal:line.costoUnitarioReal,
    proveedor:line.proveedor,proveedorKey:line.proveedorKey});
 }
 return next;
}
// Receipt identity v1 covers the order index and SKU, but not the sale link.
// Do not rely on a mutable position or the receiver's code-only fallback.
function saleLine(saleKey,items,row){
 const index=Costs.resolve(items,row),item=items[index];
 check(row.sourceLine===index||row.sourceLine===String(index)||row.sourceLine===saleKey+':'+index);
 check(amount(row.sourceSaleQty)&&row.sourceSaleQty===Costs.quantity(item));
 check(amount(row.sourceOriginalUnit)&&row.sourceOriginalUnit===item.costoUnitarioAntesPreparacion);
 const aliases=i=>[i.productoFbKey,i.productoKey,i.productoId,i.pid,i.fbKeyProducto].filter(v=>v!=null&&v!=='');
 const keys=aliases(item);
 check(keys.length&&keys.every(k=>k===row.productoKey));
 const code=v=>String(v??'').trim().toUpperCase();
 const expected=code(row.codigo);
 if(expected)check([item.cod,item.codigo].every(v=>!code(v)||code(v)===expected));
 check(!items.some((other,i)=>i!==index&&(aliases(other).includes(row.productoKey)||
  (expected&&!aliases(other).length&&[other.cod,other.codigo].some(v=>code(v)===expected)))));
 return index;
}
function calculate({kind,orderKey,saleKey,sale,orders,origins,actor,stamp}){
 check(kind==='incorrect-entry'&&key(actor)&&key(saleKey)&&key(orderKey)&&Number.isSafeInteger(stamp)&&stamp>0);
 check(sale.fbKey==null||sale.fbKey===saleKey);
 const ids=sale.ordenesCompraIds,applied=sale.recepcionesAplicadas;
 check(Array.isArray(ids)&&ids.includes(orderKey)&&ids.length===new Set(ids).size&&sameKeys(orders,ids));
 check(validMap(applied)&&sameKeys(origins,Object.keys(applied)));
 check(['recepcion_parcial','recibida_parcial_o_total'].includes(sale.compraEstado));
 check(Array.isArray(sale.items)&&!sale.anulado&&!sale.anulada&&!sale.eliminado&&sale.compraEstado!=='cerrada');
 const groups=new Map(),seen=new Set(),removed=new Set();
 let active=0;
 for(const id of ids){
  const order=orders[id];
  check((order.fbKey==null||order.fbKey===id)&&(order.ventaKey==null||order.ventaKey===saleKey));
  check(order.ventaFbKey===saleKey&&(order.ventaId==null||order.ventaId===sale.id)&&Array.isArray(order.items)&&order.items.length);
  check(!order.recepcionPendiente&&!order.cancelacionPendiente&&!order.generacionPendiente);
  const receipts=order.recepciones??[];
  check(Array.isArray(receipts));
  if(order.anulada||order.estado==='cancelada'){
   check(id!==orderKey&&order.estado==='cancelada'&&receipts.every(r=>!Object.hasOwn(applied,r.id)));
   continue;
  }
  check(receipts.length?['recepcion_parcial','recibida'].includes(order.estado):['borrador','enviada'].includes(order.estado));
  if(id!==orderKey)active++;
  check(!order.anulacionRecepcion&&order.conciliadoEn==null&&order.conciliadoPor==null);
  const totals=new Map();
  for(const receipt of receipts){
   const rid=receipt.id;
   check(!seen.has(rid)&&Object.hasOwn(applied,rid)&&applied[rid]===receipt.ts&&receipt.ts<=stamp);
   Identity.verify({orderKey:id,order,operationId:rid,record:origins[rid]});
   seen.add(rid);
   if(id===orderKey)removed.add(rid);
   const indexes=new Set();
   for(const line of receipt.items){
    const row=order.items[line.index],index=saleLine(saleKey,sale.items,row);
    check(!indexes.has(index)&&key(line.proveedorKey)&&typeof line.proveedor==='string'&&line.proveedor.trim());
    indexes.add(index);
    const total=totals.get(line.index)||{qty:0,cost:0};
    total.qty=Money.quantitySum([total.qty,line.cantidad]);
    total.cost=Money.sum([total.cost,Money.product(line.cantidad,line.costoUnitarioReal)]);
    total.last=line;
    totals.set(line.index,total);
    if(!groups.has(index))groups.set(index,[]);
    groups.get(index).push({id,rid,ts:receipt.ts,row,line});
   }
  }
  order.items.forEach((row,index)=>{
   const total=totals.get(index);
   check((row.cantidadRecibida??0)===(total?.qty??0));
   if(total)check(row.ultimoCostoReal===total.last.costoUnitarioReal&&row.proveedorFinalKey===total.last.proveedorKey&&
    row.proveedorFinal===total.last.proveedor&&row.cantidadCostoReal===total.qty&&row.costoRealAcumulado===total.cost&&
    row.costoUnitarioReal===total.cost/total.qty&&total.qty<=(row.cantidadOrdenada??row.cantidad));
  });
  if(receipts.length)check(order.totalRealRecibido===Money.sum([...totals.values()].map(t=>t.cost)));
 }
 check(removed.size&&seen.size===Object.keys(applied).length);
 const next=structuredClone(sale),lines=[];
 for(const [index,events] of groups){
  const item=sale.items[index];
  events.sort((a,b)=>a.ts-b.ts);
  check(events.every((e,i)=>!i||e.ts!==events[i-1].ts||e.id===events[i-1].id));
  const expected=replay(item,events);
  for(const name of [...facts,'costoTotalCompra','costoUnitarioCompra','costoTotalPresupuestado','costoUnitarioPresupuestado']){
   check(item[name]===expected[name]);
  }
  const kept=events.filter(e=>e.id!==orderKey);
  if(kept.length===events.length)continue;
  const after=next.items[index]=replay(item,kept);
  const received=after.cantidadCompraReal??0;
  const uncovered=Money.quantitySum([item.preparacionCompra?.cantidadComprar??Costs.quantity(item),-received]);
  check(uncovered>=0);
  lines.push({index,productKey:events[0].row.productoKey,received,uncovered,before:item.costoTotalCompra,after:after.costoTotalCompra,
    margin:amount(item.sub)?Money.sum([item.sub,-after.costoTotalCompra]):null});
 }
 for(const id of removed)delete next.recepcionesAplicadas[id];
 const remaining=seen.size-removed.size;
 if(!remaining)delete next.recepcionesAplicadas;
 let complete=true;
 for(const [i,item] of next.items.entries()){
  check(amount(item.costoTotalCompra));
  if(!groups.has(i))check((item.cantidadCompraReal??0)===0&&(item.costoRealCompraAcumulado??0)===0);
  const demand=item.preparacionCompra?.cantidadComprar??Costs.quantity(item);
  if(Money.quantitySum([demand,-(item.cantidadCompraReal??0)])!==0)complete=false;
 }
 check(Money.sum(sale.items.map(i=>i.costoTotalCompra))===sale.costoTotal);
 next.costoTotal=Money.sum(next.items.map(i=>i.costoTotalCompra));
 const base=sale.subtotal>0?sale.subtotal:Math.max(0,(sale.total??sale.totalVenta)-(sale.conIva===false?0:(sale.iva??0)));
 check(amount(base));
 const margin=cost=>base>0?(base-cost)/base*100:0;
 check(sale.margenPct===margin(sale.costoTotal));
 next.margenPct=margin(next.costoTotal);
 next.compraEstado=remaining?(complete?'recibida_parcial_o_total':'recepcion_parcial'):(active?'ordenada':'preparacion');
 next.conciliacionCompraActualizadaEn=stamp;
 next.conciliacionCompraActualizadaPor=actor;
 return {sale:next,lines};
}
function plan(input){
 try{return calculate(input);}catch{
  throw Object.assign(Error('Revisá los comprobantes, vínculos y costos originales de la venta.'),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409});
 }
}
module.exports=Object.freeze({plan});
