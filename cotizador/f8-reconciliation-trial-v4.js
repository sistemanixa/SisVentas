'use strict';
// Diagnóstico y compensación exclusiva del laboratorio local ficticio.
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const Plan=require('./local-admin-delete-plan-v4');
const {digest}=require('./labor-guard');
const Match=require('./payment-membership-matcher');
const {check}=Plan;
const one=(map,why)=>{
 const values=Object.values(map||{});
 check(values.length===1,why);
 return values[0];
};
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['constructor','__proto__','prototype'].includes(v);
function linked(rows,saleKey,sale){
 return Object.entries(rows).filter(([,row])=>Match.belongsToSale(row,{...sale,fbKey:saleKey}));
}
function mentions(row,refs){
 return row&&typeof row==='object'?Object.entries(row).some(([k,v])=>refs.has(k)||mentions(v,refs)):refs.has(row);
}
function reconcile(raw,saleKey){
 const get=name=>raw['sisventas/'+name],sale=get('ventas')[saleKey];
 const otKey=sale.otId,listKey=sale.listaMaterialesId,orderKey=one(sale.ordenesCompraIds,'orders');
 check([otKey,listKey,orderKey].every(key),'links');
 const ot=get('ordenes_trabajo')[otKey],order=get('ordenes')[orderKey],list=get('listas_materiales')[listKey];
 for(const [domain,row]of [['ordenes_trabajo',ot],['ordenes',order],['listas_materiales',list]]){
  check(row&&row.ventaFbKey===saleKey&&row.ventaId===sale.id&&linked(get(domain),saleKey,sale).length===1,'sale-link');
  for(const name of ['presupuestoFbKey','conversionId'])if(row[name])check(row[name]===sale[name],'cycle');
 }
 check(order.listaMaterialesId===listKey&&one(list.ordenesIds,'orders')===orderKey&&
  one(list.compraConfirmacion?.ordenes,'confirmation').fbKey===orderKey&&order.estado==='recibida'&&list.estado==='recibida','receipt');
 const receipt=one(order.recepciones,'receipts'),item=one(order.items,'order-lines'),line=one(list.items,'list-lines');
 const bought=one(receipt.items,'receipt-lines'),sold=one(sale.items,'sale-lines'),sku=item.productoKey;
 const material=one(ot.materiales,'materials'),remito=one(ot.remitosEntrega,'remitos'),delivery=one(remito.items,'delivery-lines');
 const stock=get('inventario_operativo')[sku],transition=ot.stockTransition;
 check(key(sku)&&[line.productoKey,sold.productoFbKey,material.productoKey,delivery.productoKey].every(v=>v===sku),'sku');
 check(key(receipt.id)&&order._svPurchaseOperation===receipt.id&&list._svPurchaseOperation===receipt.id&&
  Object.keys(sale.recepcionesAplicadas||{}).length===1&&sale.recepcionesAplicadas?.[receipt.id]===receipt.ts&&stock?.operaciones?.[receipt.id]===receipt.ts&&
  stock.costoReferenciaStock?.order===orderKey&&stock.costoReferenciaStock.receipt===receipt.id,'receipt-proof');
 check(key(remito.id)&&ot.remitosEntrega[remito.id]===remito&&remito.otId===ot.id&&delivery.ventaFbKey===saleKey&&
  stock.stockTransition?.operationId===remito.id&&stock.stockTransition.otKey===otKey&&stock._svReadOperation===remito.id&&
  !remito.ajustesStock&&transition?.kind==='custody'&&transition.otKey===otKey&&transition.afterOTRevision===ot.stockFlowRevision&&
  one(transition.groups,'groups').productKey===sku&&ot.custodiaRendida===true&&ot.estado==='completada'&&sale.estadoInst==='instalado','custody-proof');
 const qty=bought.cantidad,after=one(transition.lines,'custody-lines').after;
 check(Number.isFinite(qty)&&qty>0&&[item.cantidadRecibida,item.cantidadOrdenada,line.cantidadComprar,sold.qty,delivery.cantidad,
  material.entregada,material.instalada,after.instalada,after.entregada].every(v=>v===qty)&&line.usarExistente===0&&
  ['devuelta','devueltaPendiente','danada','faltante','enTecnico'].every(k=>material[k]===0&&after[k]===0),'quantities');
 const [paymentKey,payment]=one(linked(get('pagos'),saleKey,sale),'payments');
 check(payment.ventaFbKey===saleKey&&payment.ventaId===sale.id&&payment.monto===sale.total&&sale.totalPagado===sale.total&&
  !payment.anulado&&!payment.grupoPago&&!payment.pagoCuentaGrupo&&!payment.comprobanteCuenta,'payment');
 const refs=new Set([orderKey,listKey,otKey,receipt.id,remito.id,paymentKey]);
 const own=new Map([['ventas',saleKey],['ordenes',orderKey],['listas_materiales',listKey],['ordenes_trabajo',otKey],['pagos',paymentKey],['inventario_operativo',sku]]);
 for(const [path,rows]of Object.entries(raw)){
  const domain=path.split('/')[1];
  for(const [id,row]of Object.entries(rows)){
   if(own.get(domain)===id)continue;
   if(!mentions(row,refs))continue;
   // Los acuses propios son evidencia inmutable. No se excluyen del corte ni del validador.
   const result=row.result;
   check(path==='sv_labor_receipts'&&(
    (result?.operationId===receipt.id&&(result.approved===true||result.projected===true))||
    (result?.created===true&&result.key===otKey&&result.id===ot.id)
   ),'shared');
  }
 }
 return {received:qty,delivered:delivery.cantidad,installed:material.instalada,net:qty-delivery.cantidad,paid:payment.monto};
}
async function assess({kind,raw,saleKey,authority,databaseId,cutId}){
 check(kind==='v4-fictional'&&key(saleKey)&&key(databaseId)&&key(cutId),'lab');
 const actor=Plan.rights(authority());
 check(actor.canDeleteSale&&actor.canDeleteOT,'permission');
 const sourceHash=digest(raw),originals=structuredClone(raw);
 async function reason(reverseSales){
  const operation={target:{scope:'venta',saleKey},id:randomUUID(),at:Date.now(),reverseSales};
  try{await Plan.build({raw:originals,actor,databaseId,cutId,operation});}
  catch(error){
   if(['SV_SALE_DELETE_ACTIVITY','SV_SALE_DELETE_STOCK_REVIEW'].includes(error.code))return error.code;
   throw error;
  }
  return null;
 }
 const normal=await reason([]),reverse=await reason([saleKey]);
 check(normal==='SV_SALE_DELETE_ACTIVITY'&&reverse==='SV_SALE_DELETE_STOCK_REVIEW','different-route');
 let evidence=null,review;
 try{evidence=reconcile(originals,saleKey);}
 catch(error){if(error.code!=='SV_LOCAL_DELETE_REVIEW')throw error;review=error.reason;}
 check(same(actor,Plan.rights(authority()))&&sourceHash===digest(raw)&&sourceHash===digest(originals),'stale');
 return {status:'blocked',sourceHash,normal,reverse,evidence,...(review?{review}:{})};
}
module.exports={assess};

// Contrato separado para el proveedor local. Los tres justificantes proceden del
// anfitrión, nunca del ticket de la solicitud. No deducir devoluciones de saldos.
function verifySettlement(raw,operation,proof){
 const {target:{saleKey},databaseId,cutId}=operation;
 check(proof?.kind==='v4-fictional'&&proof.databaseId===databaseId&&proof.cutId===cutId&&
  proof.sourceHash===digest(raw)&&proof.saleKey===saleKey,'settlement-source');
 const {recovery,supplier,refund}=proof;
 const events=[recovery,supplier,refund];
 check(events.every(e=>key(e?.id)&&key(e.uid)&&e.confirmed===true&&e.saleKey===saleKey&&
  e.sourceHash===proof.sourceHash)&&new Set(events.map(e=>e.id)).size===3,'settlement-receipts');
 const sale=raw['sisventas/ventas'][saleKey],ot=raw['sisventas/ordenes_trabajo'][sale.otId];
 const orderKey=one(sale.ordenesCompraIds,'order'),order=raw['sisventas/ordenes'][orderKey];
 const list=raw['sisventas/listas_materiales'][sale.listaMaterialesId];
 const sku=one(order.items,'line').productoKey,stock=raw['sisventas/inventario_operativo'][sku];
 const receipt=one(order.recepciones,'receipt'),remito=one(ot.remitosEntrega,'remito');
 const qty=one(receipt.items,'receipt-line').cantidad;
 const [payKey,payment]=one(linked(raw['sisventas/pagos'],saleKey,sale),'payment');
 check(recovery.kind==='returned-from-installation'&&recovery.otKey===sale.otId&&recovery.remito===remito.id&&
  recovery.custody===ot.stockTransition.operationId&&recovery.sku===sku&&recovery.qty===qty&&recovery.condition==='intact','recovery');
 check(supplier.kind==='supplier-return'&&supplier.recovery===recovery.id&&supplier.receipt===receipt.id&&
  supplier.orderKey===orderKey&&supplier.sku===sku&&supplier.qty===qty&&key(supplier.provider)&&supplier.provider===order.proveedorKey&&
  supplier.amount===order.totalRealRecibido&&supplier.amount>0&&supplier.currency===order.moneda&&
  supplier.amount===one(order.items,'line').costoRealAcumulado,'supplier-return');
 check(refund.kind==='customer-refund'&&refund.paymentKey===payKey&&payment.medio==='Efectivo'&&
  refund.amount===payment.monto&&refund.currency==='ARS'&&(!payment.moneda||payment.moneda==='ARS')&&
  (!sale.moneda||sale.moneda==='ARS')&&payment.monto>0&&!payment.comprobanteRef&&!payment.comprobanteAdjunto,'refund');
 check(stock.general===0&&stock.enCompra===0&&stock.stockFlowRevision===2&&stock.stockTransition.group===0&&
  stock._svPurchaseOperation===receipt.id&&Object.keys(stock.operaciones).length===2&&
  !['reservado','consumido','asignaciones','rendicionesOT','regularizacionesOT'].some(k=>Object.hasOwn(stock,k)),'stock-shared');
 const {prior,received,delivered}=proof;
 check(prior&&prior.sale&&prior.sale.id===sale.id&&prior.sale.clienteFbKey===sale.clienteFbKey&&
  prior.sale.total===sale.total&&prior.sale.totalPagado===sale.totalPagado&&prior.stock===null&&
  !prior.sale.listaMaterialesId&&!prior.sale.otId&&same(one(prior.sale.items,'line'),one(list.items,'line').origenVentaItem),'before-purchase');
 check(received?.general===qty&&received.enCompra===0&&received.stockFlowRevision===1&&
  received._svPurchaseOperation===receipt.id&&same(received.operaciones,stock.operaciones)&&
  received._svReadRevision+1===stock._svReadRevision,'received-cut');
 const cert=delivered?.stockTransition;
 check(cert?.kind==='delivery'&&cert.operationId===remito.id&&cert.otKey===sale.otId&&
  cert.cutId===ot.stockTransition.cutId&&cert.afterOTRevision===ot.stockTransition.beforeOTRevision&&
  same(delivered.remitosEntrega,ot.remitosEntrega)&&same(one(cert.lines,'delivery').after,one(ot.stockTransition.lines,'custody').before)&&
  one(cert.groups,'group').productKey===sku,'delivery-cut');
 check(same(proof.finalStock,stock)&&same(proof.finalOrder,order)&&same(proof.finalList,list)&&
  same(proof.finalOT,ot)&&same(proof.finalSale,sale)&&same(proof.finalPayment,payment),'final-cut');
 return {saleKey,orderKey,listKey:sale.listaMaterialesId,otKey:sale.otId,sku,payKey,qty};
}
async function compensation(source,operation,proof){
 const {raw,databaseId,cutId}=source;
 const result=await assess({kind:'v4-fictional',raw,authority:()=>operation.actor,saleKey:operation.target.saleKey,databaseId,cutId});
 check(result.evidence&&result.evidence.net===0,result.review||'not-exclusive');
 const refs=verifySettlement(raw,operation,proof);
 const {saleKey,orderKey,listKey,otKey,sku,payKey,qty}=refs;
 const salePath='sisventas/ventas/'+saleKey,otPath='sisventas/ordenes_trabajo/'+otKey;
 // Cancelación efectiva de la compra íntegra ya devuelta. El archivo es parte
 // del mismo commit y conserva los documentos, la OT y las constancias.
 const archive={...refs,proofHash:digest(proof),refund:proof.refund,supplier:proof.supplier,recovery:proof.recovery,operationId:operation.id,sourceHash:source.hash,
  movements:[{id:proof.recovery.id,qty},{id:proof.supplier.id,qty:-qty}],net:0};
 const canceledSale={...raw['sisventas/ventas'][saleKey]};
 for(const k of ['listaMaterialesId','ordenesCompraIds','recepcionesAplicadas','compraEstado'])delete canceledSale[k];
 const inverse={
  ['sisventas/ordenes/'+orderKey]:null,['sisventas/listas_materiales/'+listKey]:null,
  [salePath]:canceledSale
 };
 const settled=Plan.apply(raw,inverse);
 // Ninguna excepción al veto: volver a planificar con los controles completos,
 // incluidos terceros, documentos, índices financieros, agenda y presupuestos.
 const deletion=await Plan.build({raw:settled,actor:operation.actor,operation,databaseId,cutId});
 const patch={...inverse,...deletion.patch};
 check(deletion.patch[salePath]===null&&deletion.patch['sisventas/pagos/'+payKey]===null&&
  deletion.patch[otPath]?.eliminado===true&&deletion.stock.length===0,'unexpected-cascade');
 const allowed=new Set([salePath,otPath,'sisventas/pagos/'+payKey,'sisventas/ordenes/'+orderKey,'sisventas/listas_materiales/'+listKey]);
 check(Object.keys(patch).every(k=>allowed.has(k)),'shared-cascade');
 check(same(patch[otPath],{...proof.finalOT,eliminado:true}),'archive-ot');
 const counts={...deletion.counts,ordenes:1,listas_materiales:1};
 return {counts,stock:[],patch,archive,finish:backup=>{
  check(backup.sourceHash===source.hash&&same(backup.raw,raw),'backup-source');
  return {};
 }};
}
module.exports.compensation=compensation;
module.exports.verifySettlement=verifySettlement;
