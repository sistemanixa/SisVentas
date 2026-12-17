'use strict';
const Costs=require('./commercial-models/purchase-receipt-costs.v1');
const Money=require('./commercial-models/commercial-money.v1');
const {isDeepStrictEqual:same}=require('node:util');
const fail=()=>Object.assign(new Error('La recepción cambió o requiere revisar sus cantidades y destino.'),{code:'SV_PURCHASE_RECEIPT_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,orderKey,order,sale,inventory,lines,stamp,actor}){
  if(!key(operationId)||!key(orderKey)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!order||!Array.isArray(order.items)||!Array.isArray(lines)||!lines.length||lines.length>100||order.generacionPendiente||order.cancelacionPendiente||order.recepcionPendiente||['cancelada','recibida'].includes(order.estado))throw fail();
  // A receipt is an all-record operation. Mixed prior markers are not a replay.
  if((order.recepciones||[]).some(r=>r.id===operationId))throw fail();
  const linked=!!order.ventaFbKey;
  // Reject conflicting originals before deriving inventory, sale or receipt evidence.
  if(order.anulada||order.anulacionRecepcion||(order.fbKey!=null&&order.fbKey!==orderKey)||
     (order.ventaKey!=null&&order.ventaKey!==order.ventaFbKey)||(order.ventaId&&!linked))throw fail();
  if(linked){
    if(!key(order.ventaFbKey)||!sale||!Array.isArray(sale.items)||sale.eliminado||sale.anulada||sale.anulado||
       sale.compraEstado==='cerrada'||sale.estadoPago==='anulada'||(sale.fbKey!=null&&sale.fbKey!==order.ventaFbKey)||
       (order.ventaId!=null&&sale.id!=null&&order.ventaId!==sale.id))throw fail();
    const refs=sale.ordenesCompraIds;
    if(refs!=null&&(!Array.isArray(refs)||!refs.includes(orderKey)||new Set(refs).size!==refs.length||!refs.every(key)))throw fail();
  }
  const nextOrder=structuredClone(order),nextSale=linked?structuredClone(sale):null,stocks={},used=new Set(),saleRows=new Set();
  const grouped=new Map();
  for(const line of lines){
    if(!Number.isSafeInteger(line.index)||line.index<0||used.has(line.index)||!nonnegative(line.quantity)||line.quantity===0||!nonnegative(line.unitCost)||!key(line.providerKey)||typeof line.provider!=='string'||!line.provider.trim())throw fail();
    used.add(line.index);
    const before=order.items[line.index],item=nextOrder.items[line.index];
    if(!before||!same(before,line.expectedItem))throw fail();
    const ordered=before.cantidadOrdenada??before.cantidad,received=before.cantidadRecibida??0;
    if(!nonnegative(ordered)||!nonnegative(received)||Money.quantitySum([received,line.quantity])>ordered)throw fail();
    const product=before.productoKey||before.codigo;if(!key(product))throw fail();
    if(Object.hasOwn(inventory?.[product]||{},'stockFlowRevision')&&Number(line.quantity.toFixed(2))!==line.quantity)throw fail();
    const group=grouped.get(product)||{quantity:0,cost:0};
    group.quantity=Money.quantitySum([group.quantity,line.quantity]);group.cost=Money.sum([group.cost,Money.product(line.quantity,line.unitCost)]);grouped.set(product,group);
    const previousQty=before.cantidadCostoReal??received,previousCost=before.costoRealAcumulado??0;
    if(!nonnegative(previousQty)||!nonnegative(previousCost))throw fail();
    Object.assign(item,{costoUnitarioPresupuestado:before.costoUnitarioPresupuestado??before.costoUnitario,cantidadRecibida:Money.quantitySum([received,line.quantity]),cantidadCostoReal:Money.quantitySum([previousQty,line.quantity]),costoRealAcumulado:Money.sum([previousCost,Money.product(line.quantity,line.unitCost)]),ultimoCostoReal:line.unitCost,proveedorFinal:line.provider,proveedorFinalKey:line.providerKey});
    item.costoUnitarioReal=item.costoRealAcumulado/item.cantidadCostoReal;
    if(linked){
      const index=Costs.resolve(nextSale.items,before);if(saleRows.has(index))throw fail();saleRows.add(index);
      nextSale.items[index]=Costs.apply(nextSale.items[index],before,{qty:line.quantity,costoUnitarioReal:line.unitCost,proveedor:line.provider,proveedorKey:line.providerKey},i=>i.costoTotalCompra??Money.product(Costs.original(i),Costs.quantity(i)));
    }
  }
  for(const [product,group] of grouped){
    const original=inventory?.[product],clean=original&&Object.hasOwn(original,'stockFlowRevision');
    if(!original||!(clean?['general','enCompra']:['general','reservado','enCompra']).every(field=>nonnegative(original[field]))||original.enCompra<group.quantity||original.operaciones?.[operationId])throw fail();
    if(clean&&(!Number.isSafeInteger(original.stockFlowRevision)||original.stockFlowRevision<0||original.stockFlowRevision>=Number.MAX_SAFE_INTEGER||['reservado','consumido','asignaciones','rendicionesOT'].some(field=>Object.hasOwn(original,field))))throw fail();
    const next=structuredClone(original);next.enCompra=Money.quantitySum([next.enCompra,-group.quantity]);
    if(linked&&!clean){
      next.reservado=Money.quantitySum([next.reservado,group.quantity]);next.asignaciones=next.asignaciones||{};
      const previous=next.asignaciones[order.ventaFbKey]||{reservado:0,consumido:0,liberado:0};
      if(!nonnegative(previous.reservado))throw fail();
      next.asignaciones[order.ventaFbKey]={...previous,reservado:Money.quantitySum([previous.reservado,group.quantity]),ventaId:order.ventaId||''};
    }else{
      next.general=Money.quantitySum([next.general,group.quantity]);
      if(clean)next.stockFlowRevision=original.stockFlowRevision+1;
      next.costoReferenciaStock={unit:group.cost/group.quantity,order:orderKey,number:order.numero||'',stamp,receipt:operationId,basis:'costo_final_con_gastos'};
    }
    next.operaciones={...next.operaciones,[operationId]:stamp};stocks[product]=next;
  }
  const complete=nextOrder.items.every(item=>item.cantidadRecibida>=(item.cantidadOrdenada??item.cantidad));
  nextOrder.estado=complete?'recibida':'recepcion_parcial';nextOrder.recibidoEn=stamp;
  const receivedRows=nextOrder.items.filter(item=>Number(item.cantidadRecibida)>0);
  if(receivedRows.some(item=>!nonnegative(item.costoRealAcumulado)||!nonnegative(item.costoUnitarioPresupuestado??item.costoUnitario)))throw fail();
  nextOrder.totalRealRecibido=Money.sum(receivedRows.map(item=>item.costoRealAcumulado));nextOrder.totalPresupuestadoRecibido=Money.sum(receivedRows.map(item=>Money.product(item.cantidadRecibida,item.costoUnitarioPresupuestado??item.costoUnitario)));nextOrder.diferenciaCompra=Money.sum([nextOrder.totalPresupuestadoRecibido,-nextOrder.totalRealRecibido]);nextOrder.proveedorFinalResumen=[...new Set(receivedRows.map(item=>item.proveedorFinal||nextOrder.proveedor).filter(Boolean))].join(' · ');
  nextOrder.recepciones=[...(order.recepciones||[]),{id:operationId,ts:stamp,usuario:actor,items:lines.map(l=>({index:l.index,cantidad:l.quantity,costoUnitarioReal:l.unitCost,proveedor:l.provider,proveedorKey:l.providerKey}))}];
  if(nextSale){
    if(nextSale.recepcionesAplicadas?.[operationId])throw fail();
    nextSale.recepcionesAplicadas={...nextSale.recepcionesAplicadas,[operationId]:stamp};
    nextSale.costoTotal=Money.sum(nextSale.items.map(item=>item.costoTotalCompra??Money.product(Costs.original(item),Costs.quantity(item))));
    const base=Number(nextSale.subtotal)>0?Number(nextSale.subtotal):Math.max(0,Number(nextSale.total??nextSale.totalVenta??0)-(nextSale.conIva===false?0:Number(nextSale.iva||0)));if(!Number.isFinite(base))throw fail();nextSale.margenPct=base>0?(base-nextSale.costoTotal)/base*100:0;nextSale.conciliacionCompraActualizadaEn=stamp;nextSale.conciliacionCompraActualizadaPor=actor;
    nextSale.compraEstado=complete?'recibida_parcial_o_total':'recepcion_parcial';
  }
  return {order:nextOrder,sale:nextSale,inventory:stocks,complete};
}
module.exports=Object.freeze({plan});
