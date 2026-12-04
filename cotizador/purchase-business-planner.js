'use strict';
const Request=require('./purchase-commercial-request'),Confirmation=require('./purchase-confirmation-plan'),Generate=require('./purchase-order-generation-plan'),Costs=require('./purchase-preparation-cost-plan'),Graph=require('./sale-delete-target-index');
const SaleDelta=require('./purchase-commercial-delta');
const F=require('./sale-financial-dependencies-model');
const Manual=require('./purchase-manual-order-plan');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('La preparación de compra cambió. Volvé a revisarla.'),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409});
const condition=(path,value)=>value==null?{path,present:false}:{path,present:true,value};
async function plan({request,read,query,actor,stamp}){
 if(!request||request.schema!==1||!key(request.operationId)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||!request.input||typeof request.input!=='object')throw fail();
 const body=request.input,preconditions=[];
 if(typeof body.expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(body.expectedHash))throw fail();
 if(['manual-order','edit-order'].includes(request.kind)){
  const orderKey=request.kind==='manual-order'?Manual.newKey(request.operationId):body.orderKey;if(!key(orderKey)||!key(body.providerKey)||!Array.isArray(body.items))throw fail();
  const path='sisventas/ordenes/'+orderKey,before=await read(path);if(F.sourceDigest(before)!==body.expectedHash||request.kind==='manual-order'&&before!==null)throw fail();
  const retainedProvider=before?.proveedorKey===body.providerKey,provider=retainedProvider?null:await read('sisventas/proveedores/'+body.providerKey),products={},inventory={};
  if(!retainedProvider)for(const field of ['activo','nombre'])preconditions.push(condition('sisventas/proveedores/'+body.providerKey+'/'+field,provider?.[field]));
  for(const [index,row]of body.items.entries()){
   const previous=before?.items?.[index],retained=previous?.productoKey===row.productKey&&row.quantity<=(previous.cantidadOrdenada??previous.cantidad);
   if(!key(row.productKey))throw fail();if(!retained&&!Object.hasOwn(products,row.productKey)){
    const product=await read('sisventas/productos/'+row.productKey);products[row.productKey]=product;
    for(const field of ['activo','nombre','codigo','esManoDeObra','esManoObra','categoria','catId','tipoProducto','descripcion'])preconditions.push(condition('sisventas/productos/'+row.productKey+'/'+field,product?.[field]));
   }
  }
  for(const id of new Set([...body.items.map(row=>row.productKey),...(before?.items||[]).map(row=>row.productoKey||row.codigo)])){if(!key(id))throw fail();inventory[id]=await read('sisventas/inventario_operativo/'+id);}
  const result=Manual.plan({operationId:request.operationId,orderKey,order:before,orderNumber:body.number,providerKey:body.providerKey,provider,items:body.items,products,inventory,stamp,date:body.date,actor});
  return{purpose:'purchase-order',records:[{path,before,after:result.order},...Object.entries(result.inventory).map(([id,after])=>({path:'sisventas/inventario_operativo/'+id,before:inventory[id],after}))],preconditions};
 }
 if(['receipt','order-delete','order-status','order-cancel-received','order-reconcile'].includes(request.kind)){
  const order=key(body.orderKey)?await read('sisventas/ordenes/'+body.orderKey):null;
  if(!key(body.orderKey)||!order||F.sourceDigest(order)!==body.expectedHash)throw fail();
  const normalized={...body,kind:request.kind,operationId:request.operationId};
  if(['receipt','order-reconcile'].includes(request.kind)){
   const field=request.kind==='receipt'?'lines':'changes';if(!Array.isArray(body[field])||!body[field].length||body[field].length>100)throw fail();normalized[field]=[];
   for(const row of body[field]){
    if(!Number.isSafeInteger(row.index)||row.index<0||!order.items?.[row.index]||!key(row.providerKey))throw fail();
    const path='sisventas/proveedores/'+row.providerKey,provider=await read(path);if(!provider||provider.activo===false||typeof provider.nombre!=='string'||!provider.nombre.trim())throw fail();
    for(const name of ['activo','nombre'])preconditions.push(condition(path+'/'+name,provider[name]));
    normalized[field].push({index:row.index,unitCost:row.unitCost,providerKey:row.providerKey,provider:provider.nombre,...(field==='lines'?{quantity:row.quantity,expectedItem:structuredClone(order.items[row.index])}:{})});
   }
  }
  const result=await Request.plan({request:normalized,read,query,actor,stamp});
  const affected=new Set(result.records.map(r=>r.path));
  for(const dependency of result.dependencies)if(!affected.has(dependency)&&Graph.roots.some(root=>dependency.startsWith(root+'/'))){const path=Graph.recordPath(dependency)+'/sourceHash';preconditions.push(condition(path,await read(path)));}
  if(result.dependencies.includes(Graph.ROOT+'/coverage/revision'))preconditions.push(condition(Graph.ROOT+'/coverage/revision',await read(Graph.ROOT+'/coverage/revision')));
  return{purpose:request.kind==='receipt'?'purchase-receipt':request.kind==='order-status'?'purchase-order':request.kind==='order-reconcile'?'purchase-costs':'purchase-delete',records:result.records,preconditions};
 }
 if(!['confirm','apply-costs'].includes(request.kind)||!key(body.listKey))throw fail();
 const listPath='sisventas/listas_materiales/'+body.listKey,list=await read(listPath);
 if(F.sourceDigest(list)!==body.expectedHash)throw fail();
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
