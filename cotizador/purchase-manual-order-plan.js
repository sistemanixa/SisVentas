'use strict';
const crypto=require('node:crypto'),Money=require('./commercial-models/commercial-money.v1');
const Catalog=require('./purchase-catalog-policy'),RowIdentity=require('./purchase-manual-row-identity');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const fail=()=>Object.assign(Error('La orden, sus materiales o el stock pendiente requieren revisión.'),{code:'SV_PURCHASE_MANUAL_REVIEW',statusCode:409});
const newKey=operationId=>'manual_'+crypto.createHash('sha256').update(operationId).digest('hex').slice(0,32);
function plan({operationId,orderKey,order=null,orderNumber,providerKey,provider,items,products,inventory,stamp,date,actor,actorName=actor,stockMode='legacy'}){
 if(!['legacy','clean-v1'].includes(stockMode))throw fail();
 const retainedProvider=order?.proveedorKey===providerKey,providerSnapshot=retainedProvider?{nombre:order.proveedor}:provider;
 if(!key(operationId)||!key(orderKey)||!key(actor)||!key(providerKey)||!providerSnapshot||!retainedProvider&&providerSnapshot.activo===false||typeof providerSnapshot.nombre!=='string'||!providerSnapshot.nombre.trim()||!Number.isSafeInteger(stamp)||stamp<=0||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(items)||!items.length||items.length>100)throw fail();
 if(order&&(order.recepcionPendiente||order.cancelacionPendiente||order.generacionPendiente||order.anulada||!['borrador','enviada'].includes(order.estado)||!Array.isArray(order.items)||order.items.some(item=>Number(item.cantidadRecibida)>0)))throw fail();
 if(!order&&(orderKey!==newKey(operationId)||typeof orderNumber!=='string'||!/^OC-[0-9]{4,12}$/.test(orderNumber)))throw fail();
 const oldQty=new Map(),newQty=new Map(),stocks={};
 for(const row of order?.items||[]){const product=row.productoKey||row.codigo,quantity=row.cantidadOrdenada??row.cantidad;if(!key(product)||!number(quantity))throw fail();oldQty.set(product,Money.quantitySum([oldQty.get(product)||0,quantity]));}
 const nextItems=RowIdentity.resolve(order,items).map(({input,previous,requiresCatalog})=>{
  const product=products?.[input.productKey];
  if(requiresCatalog&&(!product||product.activo===false||Catalog.isLabor(product)||typeof product.codigo!=='string'||!product.codigo||typeof product.nombre!=='string'))throw fail();
  newQty.set(input.productKey,Money.quantitySum([newQty.get(input.productKey)||0,input.quantity]));
  if(previous){
   const next=structuredClone(previous);
   const previousQuantity=previous.cantidadOrdenada??previous.cantidad;
   const previousCost=typeof previous.costoUnitario==='string'&&previous.costoUnitario.trim() ? Number(previous.costoUnitario) : previous.costoUnitario;
   if(input.quantity===previousQuantity&&input.unitCost===previousCost)return next;
   const quantityField=Object.hasOwn(previous,'cantidadOrdenada')?'cantidadOrdenada':'cantidad';
   if(input.quantity!==previousQuantity)next[quantityField]=input.quantity;
   if(input.unitCost!==previousCost)next.costoUnitario=input.unitCost;
   next.subtotal=Money.product(input.quantity,input.unitCost);
   return next;
  }
  return{productoKey:input.productKey,codigo:product.codigo,descripcion:product.nombre,unidad:'Unidad',cantidadOrdenada:input.quantity,cantidadRecibida:0,costoUnitario:input.unitCost,subtotal:Money.product(input.quantity,input.unitCost)};
 });
 for(const product of new Set([...oldQty.keys(),...newQty.keys()])){
  const delta=Money.quantitySum([newQty.get(product)||0,-(oldQty.get(product)||0)]);if(!delta)continue;
  if(!Object.hasOwn(inventory||{},product))throw fail();const original=inventory[product];
  // Internal selection only. A confirmed absent SKU on a NEW order has no historical balance.
  // Existing records are never converted or stripped by this producer.
  if(stockMode==='clean-v1'&&original===null&&order!==null)throw fail();
  const before=original===null?(stockMode==='clean-v1'?{general:0,enCompra:0,stockFlowRevision:0}:{general:0,reservado:0,enCompra:0,consumido:0}):original;if(!before||!number(before.enCompra)||before.operaciones?.[operationId]||Money.quantitySum([before.enCompra,delta])<0)throw fail();
  const after=structuredClone(before);after.enCompra=Money.quantitySum([before.enCompra,delta]);after.operaciones={...after.operaciones,[operationId]:stamp};stocks[product]=after;
 }
 const total=Money.sum(nextItems.map((item,index)=>item.subtotal??Money.product(items[index].quantity,items[index].unitCost)));
 const next=order?structuredClone(order):{numero:orderNumber,origen:'manual',estado:'borrador',moneda:'ARS',recepciones:[],ts:stamp,usuario:String(actorName),creadoPorUid:actor};
 Object.assign(next,{proveedor:providerSnapshot.nombre,proveedorKey:providerKey,fecha:date,items:nextItems,total,monto:total,descripcion:nextItems.length+' materiales',actualizadoEn:stamp,actualizadoPor:String(actorName)});
 return{order:next,inventory:stocks};
}
module.exports=Object.freeze({plan,newKey});
