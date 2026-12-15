'use strict';
const Cancel=require('./purchase-preparation-cancel-plan'),Graph=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('Revisá las referencias de producto y proveedor antes de cancelar la preparación.'),{code:'SV_PURCHASE_CANCEL_INPUT',statusCode:409});
async function plan({listKey,list,read,query,operationId,actor,stamp}){
 if(!key(listKey)||!list||typeof read!=='function'||typeof query!=='function')throw fail();const sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[],children={},sales={},products={},providers={},orders={},inventory={};if(!Array.isArray(sources)||sources.length>20)throw fail();
 for(const source of sources){if(!key(source.listId)||!key(source.ventaFbKey))throw fail();children[source.listId]=source.listId===listKey?list:await read('sisventas/listas_materiales/'+source.listId);sales[source.ventaFbKey]=await read('sisventas/ventas/'+source.ventaFbKey);}
 const coverage=await read(Graph.ROOT+'/coverage');Graph.validateCoverage(coverage);
 for(const id of new Set([listKey,...sources.map(s=>s.listId)])){
  const rows=await query('sisventas/ordenes','listaMaterialesId',id);
  if(rows===undefined||rows!==null&&(typeof rows!=='object'||Array.isArray(rows)||Object.entries(rows).some(([k,row])=>!key(k)||!row||typeof row!=='object'||Array.isArray(row)||row.listaMaterialesId!==id)))throw fail();
  Object.assign(orders,rows);
 }
 if(F.digest(Graph.validateCoverage(await read(Graph.ROOT+'/coverage')))!==F.digest(coverage))throw fail();
 const stockChoices=Cancel.stockChoices({listKey,list,sources,children});
 for(const child of Object.values(children))for(const item of child?.items||[]){if(item.esManoDeObra===true||item.incluir===false)continue;const id=item.productoKey;if(!key(id))throw fail();if(!Object.hasOwn(products,id)){const product=await read('sisventas/productos/'+id);if(!product||!Array.isArray(product.proveedores)||!product.proveedores.length)throw fail();products[id]=product;for(const link of product.proveedores){if(!key(link.proveedorKey))throw fail();if(!Object.hasOwn(providers,link.proveedorKey))providers[link.proveedorKey]=await read('sisventas/proveedores/'+link.proveedorKey);}}}
 for(const {products:choices}of stockChoices)for(const product of choices)if(!Object.hasOwn(inventory,product))inventory[product]=await read('sisventas/inventario_operativo/'+product);
 return Cancel.plan({listKey,list,children,sales,products,providers,inventory,context:{operationId,ordersComplete:true,orders,graphCoverageRevision:coverage.revision,tipoCambioConfig:await read('sisventas/config/tipoCambio'),preferences:{margenProductoDefault:await read('sisventas/config/preferencias/margenProductoDefault')}},actor,stamp});
}
module.exports=Object.freeze({plan});
