'use strict';
const Generate=require('./purchase-order-generation-plan'),Local=require('./purchase-local-order-generation-plan'),Money=require('./commercial-models/commercial-money.v1');
const fail=()=>Object.assign(Error('La preparación, sus ventas o el stock cambiaron. Revisá la compra.'),{code:'SV_PURCHASE_CONFIRM_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function cleanStock(record){
 return !!record&&typeof record==='object'&&!Array.isArray(record)&&
  (!Object.hasOwn(record,'operaciones')||!!record.operaciones&&Object.getPrototypeOf(record.operaciones)===Object.prototype)&&
  nonnegative(record.general)&&nonnegative(record.enCompra)&&Number.isSafeInteger(record.stockFlowRevision)&&record.stockFlowRevision>=0&&record.stockFlowRevision<Number.MAX_SAFE_INTEGER&&
  !['reservado','consumido','asignaciones','rendicionesOT'].some(field=>Object.hasOwn(record,field));
}
function build(clean,{operationId,listKey,list,children={},sales={},inventory={},orders={},stamp,date,actor}){
 if(!key(operationId)||!key(listKey)||!list||list.splitBase||list.compraConjuntaId||list.desagrupada||list.compraConfirmacion||list.ordenesIds?.length||list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||list.cancelacionExteriorBloqueo||['cancelada','cerrada','recibida','ordenada'].includes(list.estado))throw fail();
 // V4 local vinculada a venta. Exterior tiene su propio cierre y sus propios testigos.
 if(clean&&(!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!key(list.ventaFbKey)||
   list.origen==='conjunta'||list.simuladorParaguay||list.stockExistenteReservado!=null&&list.stockExistenteReservado!==false))throw fail();
 const next=structuredClone(list),nextChildren={},nextSales={},stocks={},sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey,ventaId:list.ventaId}]:[];
 if(!Array.isArray(sources)||sources.length>20)throw fail();
 const seen=new Set(),sourceById=new Map();
 for(const source of sources){
  if(!key(source.listId)||!key(source.ventaFbKey)||seen.has(source.ventaFbKey)||sourceById.has(source.listId))throw fail();seen.add(source.ventaFbKey);sourceById.set(source.listId,source);
  const child=source.listId===listKey?list:children[source.listId],sale=sales[source.ventaFbKey];
  if(!child||child.splitBase||child.ventaFbKey!==source.ventaFbKey||source.listId!==listKey&&child.compraConjuntaId!==listKey||!sale||sale.eliminado||sale.anulada||sale.anulado||child.ordenesIds?.length||child.compraConfirmacion)throw fail();
  if(clean&&(child.stockExistenteReservado!=null&&child.stockExistenteReservado!==false||
    sale.ordenesCompraIds!=null&&(!Array.isArray(sale.ordenesCompraIds)||sale.ordenesCompraIds.length)||
    sale.listaMaterialesId!==source.listId||sale.estadoPago==='anulada'||
    !Array.isArray(child.items)||new Set(child.items.map(item=>item?.linea)).size!==child.items.length||
    [source.ventaId,child.ventaId].some(id=>id&&id!==(sale.id||sale.numero))))throw fail();
  for(const item of child.items||[]){
   const row=sale.items?.[item.linea];if(!row||String(row.cod||row.codigo)!==String(item.codigo)||Number(row.qty??row.cantidad??row.cant)!==Number(item.cantidadNecesaria))throw fail();
   if(clean&&[row.productoKey,row.productoFbKey].some(id=>id&&id!==(item.productoKey||item.codigo)))throw fail();
  }
  nextChildren[source.listId]=structuredClone(child);nextSales[source.ventaFbKey]=structuredClone(sale);
 }
 const planned=list.simuladorParaguay?Generate.plan({...list,fbKey:listKey},list.simuladorParaguay,{stamp,date,actor}):Local.plan({...list,fbKey:listKey},{stamp,date,actor});
 if(planned.some(order=>!Object.hasOwn(orders,order.fbKey)||orders[order.fbKey]!==null))throw fail();
 function stock(product){
  if(!key(product)||!Object.hasOwn(inventory,product))throw fail();if(Object.hasOwn(stocks,product))return stocks[product];const current=inventory[product]===null
   ?(clean?{general:0,enCompra:0,stockFlowRevision:0}:{general:0,reservado:0,enCompra:0,consumido:0}):inventory[product];
  if(!current||current.operaciones?.[operationId]||(clean?!cleanStock(current):
   !['general','reservado','enCompra'].every(field=>nonnegative(current[field]))))throw fail();
  return stocks[product]=structuredClone(current);
 }
 // En el circuito sin reservas, el stock existente se controla sin moverlo.
 const existingByProduct=new Map();
 for(const row of list.simuladorParaguay?.rows||Local.decisions(list).map(r=>({productKey:r.item.productoKey||r.item.codigo,existing:r.existing}))){
  if(row.purchaseExcluded===true||!(Number(row.existing)>0))continue;
  const source=list.origen==='conjunta'?sourceById.get(row.sourceListId):sources[0];if(!source)throw fail();
  const product=row.productKey||row.code,quantity=Number(row.existing),child=nextChildren[source.listId];
  if(!nonnegative(quantity))throw fail();
  if(clean){
   if(!key(product)||!Object.hasOwn(inventory,product)||!cleanStock(inventory[product]))throw fail();
   const total=Money.quantitySum([existingByProduct.get(product)||0,quantity]);
   if(total>inventory[product].general||inventory[product].operaciones?.[operationId])throw fail();
   existingByProduct.set(product,total);
   continue;
  }
  const inv=stock(product);
  const assignment=inv.asignaciones?.[source.ventaFbKey]||{reservado:0,consumido:0,liberado:0};if(!nonnegative(assignment.reservado))throw fail();
  if(child.stockExistenteReservado){if(assignment.reservado<quantity)throw fail();continue;}
  if(inv.general<quantity)throw fail();
  inv.general=Money.quantitySum([inv.general,-quantity]);inv.reservado=Money.quantitySum([inv.reservado,quantity]);inv.asignaciones={...inv.asignaciones,[source.ventaFbKey]:{...assignment,reservado:Money.quantitySum([assignment.reservado,quantity]),ventaId:source.ventaId||'',origen:'stock_general'}};
 }
 const created={};for(const order of planned){
  created[order.fbKey]={...order,generacionPendiente:false};delete created[order.fbKey].fbKey;
  for(const item of order.items){
   if(clean&&(!nonnegative(item.cantidadOrdenada)||!item.cantidadOrdenada||Number(item.cantidadOrdenada.toFixed(2))!==item.cantidadOrdenada))throw fail();
   const inv=stock(item.productoKey||item.codigo);inv.enCompra=Money.quantitySum([inv.enCompra,item.cantidadOrdenada]);
  }
 }
 for(const current of Object.values(stocks))current.operaciones={...current.operaciones,[operationId]:stamp};
 for(const source of sources){
  const ids=planned.filter(order=>order.ventaFbKey===source.ventaFbKey).map(order=>order.fbKey),child=nextChildren[source.listId];child.ordenesIds=ids;child.estado=ids.length?'ordenada':'cerrada';if(!clean)child.stockExistenteReservado=true;child.ordenadaEn=stamp;
  Object.assign(nextSales[source.ventaFbKey],{ordenesCompraIds:ids,compraEstado:ids.length?'ordenada':clean?'cerrada':'stock_reservado'});
 }
 const ids=planned.map(order=>order.fbKey);Object.assign(next,{estado:ids.length?'ordenada':'cerrada',ordenesIds:ids,ordenadaEn:stamp,...(clean?{}:{stockExistenteReservado:true}),compraConfirmacion:{estado:'completa',ordenes:planned,fecha:stamp}});
 if(nextChildren[listKey])delete nextChildren[listKey];
 return{list:next,children:nextChildren,sales:nextSales,inventory:stocks,orders:created};
}
module.exports=Object.freeze({plan:input=>build(false,input),planClean:input=>build(true,input),cleanStock});
