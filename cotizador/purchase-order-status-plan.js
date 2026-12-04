'use strict';
const Money=require('./commercial-models/commercial-money.v1');
const fail=()=>Object.assign(Error('La orden o sus cantidades pendientes requieren revisión.'),{code:'SV_PURCHASE_STATUS_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,inventory={},status,stamp,actor}){
 if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!['enviada','cancelada'].includes(status)||order.generacionPendiente||order.recepcionPendiente||order.anulada||order.estado==='recibida'||order.estado==='cancelada'&&!order.cancelacionPendiente||status==='enviada'&&order.estado!=='borrador')throw fail();
 const next=structuredClone(order),stocks={},grouped=new Map();
 if(status==='cancelada'){
  for(const item of order.items){const product=item.productoKey||item.codigo,ordered=item.cantidadOrdenada??item.cantidad,received=item.cantidadRecibida??0;if(!key(product)||!number(ordered)||!number(received)||received>ordered)throw fail();grouped.set(product,Money.quantitySum([grouped.get(product)||0,ordered,-received]));}
  for(const [product,quantity]of grouped){
   if(!quantity)continue;const before=inventory[product],legacy='cancel_'+orderKey;if(!before||!number(before.enCompra)||before.operaciones?.[operationId])throw fail();
   if(before.operaciones?.[legacy]){if(order.cancelacionPendiente!==true)throw fail();continue;}
   if(before.enCompra<quantity)throw fail();
   const after=structuredClone(before);after.enCompra=Money.quantitySum([before.enCompra,-quantity]);after.operaciones={...after.operaciones,[legacy]:stamp,[operationId]:stamp};stocks[product]=after;
  }
 }
 next.estado=status;next.actualizadoEn=stamp;next.actualizadoPor=actor;delete next.cancelacionPendiente;
 return{order:next,inventory:stocks};
}
module.exports=Object.freeze({plan});
