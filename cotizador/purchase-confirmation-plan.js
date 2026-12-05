'use strict';
const Generate=require('./purchase-order-generation-plan'),Local=require('./purchase-local-order-generation-plan'),Money=require('./commercial-models/commercial-money.v1');
const fail=()=>Object.assign(Error('La preparación, sus ventas o el stock cambiaron. Revisá la compra.'),{code:'SV_PURCHASE_CONFIRM_REVIEW',statusCode:409});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
function plan({operationId,listKey,list,children={},sales={},inventory={},orders={},stamp,date,actor}){
 if(!key(operationId)||!key(listKey)||!list||list.splitBase||list.compraConjuntaId||list.desagrupada||list.compraConfirmacion||list.ordenesIds?.length||list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||list.cancelacionExteriorBloqueo||['cancelada','cerrada','recibida','ordenada'].includes(list.estado))throw fail();
 const next=structuredClone(list),nextChildren={},nextSales={},stocks={},sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey,ventaId:list.ventaId}]:[];
 if(!Array.isArray(sources)||sources.length>20)throw fail();
 const seen=new Set(),sourceById=new Map();
 for(const source of sources){
  if(!key(source.listId)||!key(source.ventaFbKey)||seen.has(source.ventaFbKey)||sourceById.has(source.listId))throw fail();seen.add(source.ventaFbKey);sourceById.set(source.listId,source);
  const child=source.listId===listKey?list:children[source.listId],sale=sales[source.ventaFbKey];
  if(!child||child.splitBase||child.ventaFbKey!==source.ventaFbKey||source.listId!==listKey&&child.compraConjuntaId!==listKey||!sale||sale.eliminado||sale.anulada||sale.anulado||child.ordenesIds?.length||child.compraConfirmacion)throw fail();
  for(const item of child.items||[]){
   const row=sale.items?.[item.linea];if(!row||String(row.cod||row.codigo)!==String(item.codigo)||Number(row.qty??row.cantidad??row.cant)!==Number(item.cantidadNecesaria))throw fail();
  }
  nextChildren[source.listId]=structuredClone(child);nextSales[source.ventaFbKey]=structuredClone(sale);
 }
 const planned=list.simuladorParaguay?Generate.plan({...list,fbKey:listKey},list.simuladorParaguay,{stamp,date,actor}):Local.plan({...list,fbKey:listKey},{stamp,date,actor});
 if(planned.some(order=>!Object.hasOwn(orders,order.fbKey)||orders[order.fbKey]!==null))throw fail();
 function stock(product){
  if(!key(product)||!Object.hasOwn(inventory,product))throw fail();if(stocks[product])return stocks[product];const current=inventory[product]===null?{general:0,reservado:0,enCompra:0,consumido:0}:inventory[product];
  if(!current||!['general','reservado','enCompra'].every(field=>nonnegative(current[field]))||current.operaciones?.[operationId])throw fail();
  return stocks[product]=structuredClone(current);
 }
 for(const row of list.simuladorParaguay?.rows||Local.decisions(list).map(r=>({productKey:r.item.productoKey||r.item.codigo,existing:r.existing}))){
  if(row.purchaseExcluded===true||!(Number(row.existing)>0))continue;
  const source=list.origen==='conjunta'?sourceById.get(row.sourceListId):sources[0];if(!source)throw fail();
  const product=row.productKey||row.code,quantity=Number(row.existing),inv=stock(product),child=nextChildren[source.listId];
  if(!nonnegative(quantity))throw fail();
  const assignment=inv.asignaciones?.[source.ventaFbKey]||{reservado:0,consumido:0,liberado:0};if(!nonnegative(assignment.reservado))throw fail();
  if(child.stockExistenteReservado){if(assignment.reservado<quantity)throw fail();continue;}
  if(inv.general<quantity)throw fail();
  inv.general=Money.quantitySum([inv.general,-quantity]);inv.reservado=Money.quantitySum([inv.reservado,quantity]);inv.asignaciones={...inv.asignaciones,[source.ventaFbKey]:{...assignment,reservado:Money.quantitySum([assignment.reservado,quantity]),ventaId:source.ventaId||'',origen:'stock_general'}};
 }
 const created={};for(const order of planned){
  created[order.fbKey]={...order,generacionPendiente:false};delete created[order.fbKey].fbKey;
  for(const item of order.items){const inv=stock(item.productoKey||item.codigo);inv.enCompra=Money.quantitySum([inv.enCompra,item.cantidadOrdenada]);}
 }
 for(const current of Object.values(stocks))current.operaciones={...current.operaciones,[operationId]:stamp};
 for(const source of sources){
  const ids=planned.filter(order=>order.ventaFbKey===source.ventaFbKey).map(order=>order.fbKey),child=nextChildren[source.listId];child.ordenesIds=ids;child.estado=ids.length?'ordenada':'cerrada';child.stockExistenteReservado=true;child.ordenadaEn=stamp;
  Object.assign(nextSales[source.ventaFbKey],{ordenesCompraIds:ids,compraEstado:ids.length?'ordenada':'stock_reservado'});
 }
 const ids=planned.map(order=>order.fbKey);Object.assign(next,{estado:ids.length?'ordenada':'cerrada',ordenesIds:ids,ordenadaEn:stamp,stockExistenteReservado:true,compraConfirmacion:{estado:'completa',ordenes:planned,fecha:stamp}});
 if(nextChildren[listKey])delete nextChildren[listKey];
 return{list:next,children:nextChildren,sales:nextSales,inventory:stocks,orders:created};
}
module.exports=Object.freeze({plan});
