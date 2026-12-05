'use strict';
// Read-only server assembler. Authority and final original/query revalidation belong
// to the issuer. Prices/providers are approval-time snapshots, not a promise to
// choose the cheapest provider again when the approved SDK patch is committed.
const {isDeepStrictEqual:same}=require('node:util');
const Preparation=require('./commercial-models/purchase-sale-preparation-model.v1');
const Material=require('./commercial-models/purchase-sale-material-item.v1');
const Catalog=require('./purchase-catalog-policy'),Graph=require('./sale-delete-target-index'),Manifest=require('./purchase-scalar-manifest');
const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const scalar=value=>typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value);
const fail=(message='La venta o sus proveedores requieren revisión antes de preparar la compra.')=>Object.assign(Error(message),{code:'SV_PURCHASE_PREPARATION_INPUT',statusCode:409});
const unavailable=()=>Object.assign(Error('No se pudo verificar una fuente de la preparación de compra.'),{code:'SV_PURCHASE_PREPARATION_READ',statusCode:503});
const productFields=['activo','fbKey','id','nombre','descripcion','codigo','cod','esManoDeObra','esManoObra','categoria','catId','tipoProducto','unidad','metrosPorPresentacion','cantidadPorPresentacion','contenidoPresentacion'];
const providerFields=['activo','nombre','id','fbKey','key','pais','monedaPrecios','url'];
const linkFields=['proveedorKey','proveedorFbKey','nombre','proveedor','costoRealArs','precioArsPublicado','precio','sinIva','disponibilidadProveedor','disponibilidad','estadoStock','disponibilidadProveedorTexto','disponibilidadTexto','url','codigoProveedor','codigoProductoProveedor','skuProveedor','codigo','sku','actualizado','pais','monedaPublicada','monedaPrecio','monedaOriginal','precioOriginal','dolarUsado'];
const productAliases=['productoKey','productoId','pid','fbKeyProducto','productoFbKey','productKey'];
function productKey(item){const aliases=productAliases.filter(field=>item[field]!=null&&item[field]!=='').map(field=>item[field]);if(!aliases.length||aliases.some(value=>!key(value))||aliases.some(value=>value!==aliases[0]))throw fail('Falta una referencia inequívoca de producto en la venta.');return aliases[0];}
function scalarFields(record,fields){if(fields.some(field=>record[field]!=null&&!scalar(record[field])))throw fail('La forma del producto o proveedor requiere revisión.');}
function quantity(item){const values=['qty','cantidad','cant'].filter(field=>item[field]!==undefined).map(field=>Number(item[field]));if(!values.length||values.some(value=>!Number.isFinite(value)||value<=0||value!==values[0]))throw fail('Revisá las cantidades originales de la venta.');return values[0];}
async function plan({saleKey,sale,read,query,actor,stamp,operationId}){
 if(!key(saleKey)||saleKey.length>114||!plain(sale)||typeof read!=='function'||typeof query!=='function'||!key(actor)||!key(operationId)||!Number.isSafeInteger(stamp)||stamp<=0)throw fail();
 const preconditions=new Map(),products=new Map(),providers=new Map();
 async function get(path){let value;try{value=await read(path);}catch(_){throw unavailable();}if(value===undefined)throw unavailable();return value;}
 async function find(path,field,value){let rows;try{rows=await query(path,field,value);}catch(_){throw unavailable();}if(rows===undefined)throw unavailable();if(rows!==null&&!plain(rows))throw fail('No se pudo verificar si ya existe una preparación.');return rows||{};}
 function condition(path,value){const next=value==null?{path,present:false}:{path,present:true,value};if(next.present&&!scalar(value))throw fail('Una referencia de la cotización requiere revisión.');if(preconditions.has(path)&&!same(preconditions.get(path),next))throw fail();preconditions.set(path,next);}
 function pin(path,record,fields){scalarFields(record,fields);for(const field of fields)condition(path+'/'+field,record[field]);}
 const salePath='sisventas/ventas/'+saleKey,before=await get(salePath);
 if(!plain(before)||!same(before,sale)||!Array.isArray(before.items)||!before.items.length||before.items.length>200||Object.keys(before.items).length!==before.items.length||before.eliminado||before.anulada||before.anulado||['anulada','anulado','cancelada','cancelado'].includes(String(before.estado||'').toLowerCase()))throw fail();
 const listKey='venta_'+saleKey,listPath='sisventas/listas_materiales/'+listKey;
 if(before.listaMaterialesId||before.compraEstado||before.ordenesCompraIds!=null&&(!Array.isArray(before.ordenesCompraIds)||before.ordenesCompraIds.length))throw fail('La venta ya tiene una preparación o referencias de compra.');
 const config=await get(Graph.CONFIG),coverage=await get(Graph.ROOT+'/coverage');try{Graph.validateConfig(config,coverage);}catch(_){throw fail('El circuito de vínculos de Compras no está preparado.');}
 condition(Graph.ROOT+'/coverage/revision',coverage.revision);
 if(await get(listPath)!==null)throw fail('La venta ya tiene una preparación de compra.');
 if(Object.keys(await find('sisventas/listas_materiales','ventaFbKey',saleKey)).length)throw fail('La venta ya tiene una preparación de compra.');
 const saleIds=[before.id,before.numero].filter(value=>value!=null&&value!=='');if(saleIds.some(value=>typeof value!=='string'))throw fail('La identidad de la venta requiere revisión.');
 for(const id of new Set(saleIds))if(Object.keys(await find('sisventas/listas_materiales','ventaId',id)).length)throw fail('Existe una preparación con la referencia de esta venta. Revisá su vínculo.');
 if(await get(Graph.ROOT+'/coverage/revision')!==coverage.revision)throw fail('Los vínculos cambiaron durante la consulta. Volvé a preparar la compra.');
 const items=[];
 for(const [index,original]of before.items.entries()){
  if(!plain(original))throw fail();quantity(original);
  if(!productAliases.some(field=>original[field]!=null&&original[field]!=='')&&Catalog.isLabor(original))continue;
  const id=productKey(original),path='sisventas/productos/'+id;
  if(!products.has(id)){
   const product=await get(path);if(!plain(product)||product.activo===false||product.fbKey!=null&&product.fbKey!==id)throw fail('El producto original no está disponible para preparar la compra.');
   scalarFields(product,productFields);products.set(id,product);pin(path,product,productFields);
  }
  const product=products.get(id);if(Catalog.isLabor(product))continue;
  if(!Array.isArray(product.proveedores)||!product.proveedores.length||product.proveedores.length>30||Object.keys(product.proveedores).length!==product.proveedores.length||typeof product.nombre!=='string'||!product.nombre.trim())throw fail('El producto necesita proveedores vinculados por su clave.');
  const seen=new Set(),masters=[];
  for(const link of product.proveedores){
   if(!plain(link)||!key(link.proveedorKey)||seen.has(link.proveedorKey)||link.proveedorFbKey!=null&&link.proveedorFbKey!==link.proveedorKey)throw fail('El vínculo de un proveedor del producto requiere revisión.');
   seen.add(link.proveedorKey);scalarFields(link,linkFields);
   if(!providers.has(link.proveedorKey)){
    const provider=await get('sisventas/proveedores/'+link.proveedorKey);
    if(!plain(provider)||typeof provider.nombre!=='string'||!provider.nombre.trim()||provider.fbKey!=null&&provider.fbKey!==link.proveedorKey||provider.id!=null&&provider.id!==link.proveedorKey)throw fail('No se pudo verificar el proveedor registrado.');
    scalarFields(provider,providerFields);providers.set(link.proveedorKey,provider);
   }
   const provider=providers.get(link.proveedorKey);masters.push({...structuredClone(provider),fbKey:link.proveedorKey});
  }
  const names=new Set();for(const master of masters){const name=master.nombre.trim().toLowerCase();if(names.has(name))throw fail('Dos proveedores vinculados comparten el mismo nombre. Revisá sus claves.');names.add(name);}
  for(const link of product.proveedores){const name=String(link.nombre||link.proveedor||'').trim().toLowerCase(),byName=masters.find(master=>master.nombre.trim().toLowerCase()===name);if(byName&&byName.fbKey!==link.proveedorKey)throw fail('El nombre y la clave del proveedor apuntan a registros distintos.');}
  for(const field of ['cod','codigo','desc','nombre','descripcion','unidad'])if(original[field]!=null&&typeof original[field]!=='string')throw fail();
  const built=Material.build({item:original,index,product:{...structuredClone(product),fbKey:id},providers:masters,stamp,actor});
  try{require('./commercial-models/purchase-material-item-shape.v1').validateMaterial(built,{originalSaleItem:original});}
  catch(error){if(error?.code==='SV_PURCHASE_MATERIAL_REVIEW')throw Object.assign(error,{statusCode:409});throw error;}
  if(!built.descripcion||built.esManoDeObra!==false||built.incluir!==true||built.productoKey!==id||!key(built.proveedorKey)||!Number.isFinite(built.costoUnitario)||built.costoUnitario<=0)throw fail('Falta un proveedor registrado con una cotización verificable.');
  const selectedIndex=product.proveedores.findIndex(link=>link.proveedorKey===built.proveedorKey),selected=product.proveedores[selectedIndex],option=built.proveedores.find(provider=>provider.proveedorKey===built.proveedorKey);
  if(selectedIndex<0||!option||option.activo===false||!option.disponible||option.exterior&&!(option.usd>0))throw fail('El proveedor elegido no tiene una cotización disponible verificable.');
  pin(path+'/proveedores/'+selectedIndex,selected,linkFields);pin('sisventas/proveedores/'+built.proveedorKey,providers.get(built.proveedorKey),providerFields);
  items.push(built);
 }
 if(!items.length)throw fail('La venta no tiene materiales comprables verificables.');
 const date=new Date(stamp).toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}),context={numero:'LM-'+String(stamp).slice(-7).padStart(7,'0'),fecha:date,ts:stamp,usuario:actor};
 let prepared;try{prepared=Preparation.plan({saleKey,sale:before,listKey,items,context});}catch(_){throw fail();}
 const after={...structuredClone(before),...prepared.saleMetadata},conditions=[...preconditions.values()];Manifest.conditions(conditions,4096);
 return {purpose:'purchase-sale-link',records:[{path:listPath,before:null,after:prepared.list},{path:salePath,before:structuredClone(before),after}],preconditions:conditions};
}
module.exports=Object.freeze({plan});
