'use strict';
const Request=require('./purchase-commercial-request'),Confirmation=require('./purchase-confirmation-plan'),Generate=require('./purchase-order-generation-plan'),Costs=require('./purchase-preparation-cost-plan'),Graph=require('./sale-delete-target-index');
const SaleDelta=require('./purchase-commercial-delta');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('La preparación de compra cambió. Volvé a revisarla.'),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409});
const condition=(path,value)=>value==null?{path,present:false}:{path,present:true,value};
async function plan({request,read,actor,stamp}){
 if(!request||request.schema!==1||!key(request.operationId)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!request.input||typeof request.input!=='object')throw fail();
 const body=request.input,preconditions=[];
 if(['receipt','order-delete'].includes(request.kind)){
  const result=await Request.plan({request:{...body,kind:request.kind,operationId:request.operationId},read,actor,stamp});
  const affected=new Set(result.records.map(r=>r.path));
  for(const dependency of result.dependencies)if(!affected.has(dependency)&&Graph.roots.some(root=>dependency.startsWith(root+'/'))){const path=Graph.recordPath(dependency)+'/sourceHash';preconditions.push(condition(path,await read(path)));}
  return{purpose:request.kind==='receipt'?'purchase-receipt':'purchase-delete',records:result.records,preconditions};
 }
 if(!['confirm','apply-costs'].includes(request.kind)||!key(body.listKey))throw fail();
 const listPath='sisventas/listas_materiales/'+body.listKey,list=await read(listPath);
 if(!list||list.splitBase||list.compraConjuntaId||list.desagrupada||list.compraConfirmacion||list.ordenesIds?.length||list.cancelacionExteriorPendiente||list.aplicacionExteriorPendiente||list.cancelacionExteriorBloqueo||['cancelada','cerrada','recibida','ordenada'].includes(list.estado)||list.simuladorParaguay?.version!==6||!list.simuladorParaguay.complete)throw fail();
 const sim=list.simuladorParaguay,sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:body.listKey,ventaFbKey:list.ventaFbKey,ventaId:list.ventaId}]:[],children={},sales={};
 if(!Array.isArray(sources)||sources.length>20)throw fail();
 for(const source of sources){
  if(!key(source.listId)||!key(source.ventaFbKey)||Object.hasOwn(sales,source.ventaFbKey))throw fail();
  children[source.listId]=source.listId===body.listKey?list:await read('sisventas/listas_materiales/'+source.listId);sales[source.ventaFbKey]=await read('sisventas/ventas/'+source.ventaFbKey);
  const child=children[source.listId],sale=sales[source.ventaFbKey];if(!child||child.splitBase||child.ventaFbKey!==source.ventaFbKey||source.listId!==body.listKey&&child.compraConjuntaId!==body.listKey||!sale||sale.eliminado||sale.anulada||sale.anulado)throw fail();
 }
 for(const row of [...sim.rows||[],...sim.extras||[]]){
  if(row.purchaseExcluded===true||row.method==='stock'||Number(row.qty??row.requestedQty??0)===0)continue;
  if(!key(row.providerKey))throw fail();const path='sisventas/proveedores/'+row.providerKey,provider=await read(path);
  if(!provider||provider.activo===false||typeof provider.nombre!=='string'||!provider.nombre.trim())throw fail();
  for(const field of ['activo','nombre'])preconditions.push(condition(path+'/'+field,provider[field]));
 }
 const records=[];
 if(request.kind==='apply-costs'){
  for(const source of sources){const before=sales[source.ventaFbKey],rows=(sim.rows||[]).filter(row=>list.origen!=='conjunta'||row.sourceListId===source.listId),after=Costs.plan({sale:before,rows,rate:sim.parameters?.usd});SaleDelta.sale({saleKey:source.ventaFbKey,before,after});records.push({path:'sisventas/ventas/'+source.ventaFbKey,before,after});}
  const next=structuredClone(list);next.aplicacionExteriorId=request.operationId;next.estado='preparacion';next.simuladorParaguay.exteriorAppliedAt=stamp;records.push({path:listPath,before:list,after:next});
  for(const source of sources)if(source.listId!==body.listKey){const hashPath=Graph.recordPath('sisventas/listas_materiales/'+source.listId)+'/sourceHash';preconditions.push(condition(hashPath,await read(hashPath)));}
  return{purpose:'purchase-costs',records,preconditions:[...new Map(preconditions.map(c=>[c.path,c])).values()]};
 }
 const date=new Date(stamp).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}),planned=Generate.plan({...list,fbKey:body.listKey},sim,{stamp,date,actor}),orders={},inventory={};
 for(const order of planned){orders[order.fbKey]=await read('sisventas/ordenes/'+order.fbKey);for(const item of order.items){const product=item.productoKey||item.codigo;if(!key(product))throw fail();if(!Object.hasOwn(inventory,product))inventory[product]=await read('sisventas/inventario_operativo/'+product);}}
 for(const row of sim.rows||[])if(row.purchaseExcluded!==true&&Number(row.existing)>0){const product=row.productKey||row.code;if(!key(product))throw fail();if(!Object.hasOwn(inventory,product))inventory[product]=await read('sisventas/inventario_operativo/'+product);}
 const result=Confirmation.plan({operationId:request.operationId,listKey:body.listKey,list,children,sales,inventory,orders,stamp,date,actor});
 records.push({path:listPath,before:list,after:result.list});
 for(const [domain,rows,before]of [['listas_materiales',result.children,children],['ventas',result.sales,sales],['inventario_operativo',result.inventory,inventory],['ordenes',result.orders,orders]])for(const [id,after]of Object.entries(rows))records.push({path:'sisventas/'+domain+'/'+id,before:before[id],after});
 return{purpose:'purchase-order',records,preconditions:[...new Map(preconditions.map(c=>[c.path,c])).values()]};
}
module.exports=Object.freeze({plan});
