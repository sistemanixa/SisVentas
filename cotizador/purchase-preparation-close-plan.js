'use strict';
const Graph=require('./sale-delete-target-index');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('Hay órdenes o recepciones pendientes. Revisá la compra antes de cerrarla.'),{code:'SV_PURCHASE_CLOSE_REVIEW',statusCode:409});
async function plan({listKey,list,read,query,stamp,actor}){
 if(!key(listKey)||!key(actor)||!Number.isSafeInteger(stamp)||!list||list.splitBase||list.compraConjuntaId||list.desagrupada||list.compraConfirmacion?.estado!=='completa'||list.aplicacionExteriorPendiente||list.cancelacionExteriorPendiente||!['ordenada','recibida'].includes(list.estado)||typeof query!=='function')throw fail();
 const sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[];if(!Array.isArray(sources)||sources.length>20)throw fail();const children={},sales={},seen=new Set(),records=[],preconditions=[];
 for(const source of sources){if(!key(source.listId)||!key(source.ventaFbKey)||seen.has(source.ventaFbKey))throw fail();seen.add(source.ventaFbKey);const child=source.listId===listKey?list:await read('sisventas/listas_materiales/'+source.listId),sale=await read('sisventas/ventas/'+source.ventaFbKey);if(!child||child.ventaFbKey!==source.ventaFbKey||source.listId!==listKey&&child.compraConjuntaId!==listKey||child.splitBase||!sale||sale.eliminado||sale.anulado||sale.anulada||sale.listaMaterialesId&&sale.listaMaterialesId!==source.listId)throw fail();children[source.listId]=child;sales[source.ventaFbKey]=sale;}
 const revision=await read(Graph.ROOT+'/coverage/revision');if(!Number.isSafeInteger(revision)||revision<1)throw fail();
 const orders={};for(const id of new Set([listKey,...sources.map(s=>s.listId)]))Object.assign(orders,await query('sisventas/ordenes','listaMaterialesId',id));
 if(await read(Graph.ROOT+'/coverage/revision')!==revision)throw fail();
 for(const [id,order]of Object.entries(orders))if(!key(id)||!order||order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente||!['recibida','cancelada'].includes(order.estado))throw fail();
 for(const row of [list,...Object.values(children)]){if(row.ordenesIds!=null&&(!Array.isArray(row.ordenesIds)||Object.keys(row.ordenesIds).length!==row.ordenesIds.length))throw fail();for(const id of row.ordenesIds||[])if(!key(id)||!Object.hasOwn(orders,id))throw fail();}
 preconditions.push({path:Graph.ROOT+'/coverage/revision',present:true,value:revision});
 for(const [id,before]of Object.entries(sales))records.push({path:'sisventas/ventas/'+id,before,after:{...structuredClone(before),compraEstado:'cerrada'}});
 const close=before=>({...structuredClone(before),estado:'cerrada',cerradaEn:stamp,cerradaPor:actor});for(const [id,before]of Object.entries(children))if(id!==listKey)records.push({path:'sisventas/listas_materiales/'+id,before,after:close(before)});records.push({path:'sisventas/listas_materiales/'+listKey,before:list,after:close(list)});
 return{purpose:'purchase-sale-link',records,preconditions};
}
module.exports=Object.freeze({plan});
