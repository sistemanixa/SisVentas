'use strict';
const Money=require('./commercial-models/commercial-money.v1'),Receipt=require('./commercial-models/purchase-receipt-costs.v1');
const fail=()=>Object.assign(Error('Los costos recibidos necesitan revisión antes de conciliarlos.'),{code:'SV_PURCHASE_RECONCILE_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,sale,inventory={},changes,stamp,actor}){
 if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!['recibida','recepcion_parcial'].includes(order.estado)||order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente||!Array.isArray(changes)||!changes.length||changes.length>100||order.ventaId&&!order.ventaFbKey||order.ventaFbKey&&(!sale||!Array.isArray(sale.items)||sale.anulado||sale.anulada||sale.eliminado))throw fail();
 const next=structuredClone(order),nextSale=order.ventaFbKey?structuredClone(sale):null,used=new Set(),saleRows=new Set(),stocks={};
 for(const change of changes){
  if(!Number.isSafeInteger(change.index)||change.index<0||used.has(change.index)||!amount(change.unitCost)||!key(change.providerKey)||typeof change.provider!=='string'||!change.provider.trim())throw fail();used.add(change.index);
  const original=order.items[change.index],row=next.items[change.index],received=original?.cantidadRecibida,previous=original?.costoRealAcumulado;
  if(!amount(received)||received<=0||!amount(previous)||original.cantidadCostoReal!==received)throw fail();
  const total=Money.product(received,change.unitCost),delta=Money.sum([total,-previous]);
  Object.assign(row,{costoRealAcumulado:total,ultimoCostoReal:change.unitCost,costoUnitarioReal:change.unitCost,proveedorFinal:change.provider,proveedorFinalKey:change.providerKey});
  if(nextSale){
   const index=Receipt.resolve(nextSale.items,original);if(saleRows.has(index))throw fail();saleRows.add(index);
   const item=nextSale.items[index],quantity=Receipt.quantity(item);
   if(!amount(item.cantidadCompraReal)||item.cantidadCompraReal<received||!amount(item.costoRealCompraAcumulado)||item.costoRealCompraAcumulado<previous||!amount(item.costoTotalCompra))throw fail();
   const actual=Money.sum([item.costoRealCompraAcumulado,delta]),effective=Money.sum([item.costoTotalCompra,delta]);if(actual<0||effective<0)throw fail();
   Object.assign(item,{costoRealCompraAcumulado:actual,costoTotalCompra:effective,costoUnitarioCompra:effective/quantity,ultimoCostoCompraReal:change.unitCost,proveedorCompraReal:change.provider,proveedorCompraRealKey:change.providerKey});
  }
 }
 const receivedRows=next.items.filter(item=>Number(item.cantidadRecibida)>0);
 if(receivedRows.some(item=>!amount(item.costoRealAcumulado)||!amount(item.costoUnitarioPresupuestado??item.costoUnitario)))throw fail();
 next.totalRealRecibido=Money.sum(receivedRows.map(item=>item.costoRealAcumulado));next.totalPresupuestadoRecibido=Money.sum(receivedRows.map(item=>Money.product(item.cantidadRecibida,item.costoUnitarioPresupuestado??item.costoUnitario)));next.diferenciaCompra=Money.sum([next.totalPresupuestadoRecibido,-next.totalRealRecibido]);next.conciliadoEn=stamp;next.conciliadoPor=actor;
 next.proveedorFinalResumen=[...new Set(receivedRows.map(item=>item.proveedorFinal||next.proveedor).filter(Boolean))].join(' · ');next.proveedoresFinales=[...new Set(receivedRows.map(item=>item.proveedorFinalKey||next.proveedorKey).filter(Boolean))];
 if(nextSale){nextSale.costoTotal=Money.sum(nextSale.items.map(item=>{if(!amount(item.costoTotalCompra))throw fail();return item.costoTotalCompra;}));const base=Number(nextSale.subtotal)>0?Number(nextSale.subtotal):Math.max(0,Number(nextSale.total??nextSale.totalVenta??0)-(nextSale.conIva===false?0:Number(nextSale.iva||0)));if(!Number.isFinite(base))throw fail();nextSale.margenPct=base>0?(base-nextSale.costoTotal)/base*100:0;nextSale.conciliacionCompraActualizadaEn=stamp;nextSale.conciliacionCompraActualizadaPor=actor;}
 else{
  const grouped=new Map();for(const item of receivedRows){const product=item.productoKey||item.codigo;if(!key(product))throw fail();const group=grouped.get(product)||{quantity:0,cost:0};group.quantity=Money.quantitySum([group.quantity,item.cantidadRecibida]);group.cost=Money.sum([group.cost,item.costoRealAcumulado]);grouped.set(product,group);}
  for(const [product,group]of grouped){const original=inventory[product];if(!original)throw fail();if(original.costoReferenciaStock?.order===orderKey){const after=structuredClone(original);after.costoReferenciaStock={...after.costoReferenciaStock,unit:group.cost/group.quantity,stamp,basis:'costo_final_con_gastos'};stocks[product]=after;}}
 }
 return{order:next,sale:nextSale,inventory:stocks};
}
module.exports=Object.freeze({plan});
