'use strict';
// Shape only: callers must still authenticate, calculate prices, check CAS and
// prove that origenVentaItem is the fresh original. Never strips legacy fields.
const text=(max=200)=>Object.freeze({type:'string',max}),number=Object.freeze({type:'number',min:0}),money=Object.freeze({type:'numeric',min:0}),bool=Object.freeze({type:'boolean'}),key=Object.freeze({type:'key',max:160}),code=Object.freeze({type:'code',max:256}),stamp=Object.freeze({type:'stamp'}),line=Object.freeze({type:'line'});
const enumeration=(...values)=>Object.freeze({type:'enum',values:Object.freeze(values)});
const object=fields=>Object.freeze({type:'object',fields:Object.freeze(fields)});
const optionalObject=fields=>Object.freeze({type:'object',nullable:true,fields:Object.freeze(fields)});
const snapshot={};
// Metadatos emitidos por getPpItems. Se cotejan contra la venta completa.
// El plan no interpreta ni descarga la imagen.
snapshot.imagenUrl=text(1048576);
snapshot.monedaOriginal=text(12);
snapshot.cotizacionTipo=text(96);
snapshot.precioUsdOriginal=number;
snapshot.cotizacionUsada=number;
snapshot.descripcionPersonalizada=text(4096);
snapshot.orden=Object.freeze({type:'integer',min:1});
snapshot.precioActualizadoEn=Object.freeze({type:'integer',min:0});
snapshot.precioVigencia=text(96);
snapshot.porcentajeVentaCompra=Object.freeze({...money,nullable:true});
for(const field of ['cod','codigo'])snapshot[field]=code;
for(const field of ['productoKey','productoId','productoFbKey','pid','fbKeyProducto','id'])snapshot[field]=Object.freeze({type:'identity'});
for(const field of ['desc','nombre','descripcion','observacion','observaciones','obs'])snapshot[field]=text(4096);
for(const field of ['unidad','proveedor','proveedorCompra','proveedorCompraReal','origenCompra','monedaCompra','origen','destinoVenta','agregadoEn','agregadoPor','costoOrigen'])snapshot[field]=text();
for(const field of ['proveedorKey','proveedorCompraKey','proveedorCompraRealKey','ventaDestinoFbKey'])snapshot[field]=key;
for(const field of ['qty','cantidad','cant','punit','precio','precioUnitario','sub','subtotal','descuento','disc','iva','costo','costoCompra','compra','precioCompra','precio_compra','costoUnitario','costoTotal','costoUnitarioCompra','costoTotalCompra','costoCompraAnterior','costoUnitarioAntesPreparacion','costoUnitarioPresupuestado','costoTotalPresupuestado','cantidadCompraReal','costoRealCompraAcumulado','ultimoCostoCompraReal','precioAcordadoCompra','cotizacionCompra','costoUnitarioUSD','costoUSD'])snapshot[field]=money;
for(const field of ['esManoDeObra','esManoObra','adicionalOT','stockPendiente','comisionCostoHistoricoPendiente'])snapshot[field]=bool;
snapshot.costoVersion=enumeration(1);snapshot.costoCapturadoEn=stamp;
snapshot.costoStockReferencia=object({orden:key,numero:text(160),fecha:stamp,cantidad:number,costoUnitario:number,cantidadFueraStock:number});
snapshot.correccionMaterialId=Object.freeze({type:'mfix'});snapshot.correccionMaterialOTKey=key;
snapshot.preparacionCompra=optionalObject(Object.fromEntries(['cantidadStock','costoStockUnitario','cantidadComprar','costoCompraUnitario'].map(f=>[f,money])));
snapshot.compraExteriorAplicada=optionalObject({origen:text(),proveedor:text(),proveedorKey:key,cantidad:money,cantidadStock:money,cantidadPendiente:money,precioUnitarioUSD:money,cotizacion:money});
snapshot.garantiaConfig=object({estado:enumeration('sin_definir','si','no'),meses:Object.freeze({type:'integer',min:0,max:120}),inicio:enumeration('instalacion','entrega'),equipo:bool,serie:bool});
snapshot.garantiaLinea=Object.freeze({type:'key',max:160});
const provider=object({nombre:text(),proveedorKey:key,proveedorRegistrado:bool,costo:number,disponible:bool,estado:text(),url:text(4096),codigoProveedor:text(256),actualizado:stamp,exterior:bool,activo:bool,usd:number,usdConverted:bool});
const localReference=optionalObject({amount:number,currency:enumeration('ARS'),basis:enumeration('current'),capturedAt:Object.freeze({type:'integer',min:1}),capturedBy:key,providerKey:key,provider:text(),priceDate:stamp});
const reference=optionalObject({amount:number,currency:enumeration('ARS','USD'),provider:text(),providerKey:key,date:stamp});
const fields=Object.freeze({linea:line,productoKey:key,codigo:code,descripcion:text(4096),unidad:text(),cantidadNecesaria:number,usarExistente:number,cantidadComprar:number,incluir:bool,esManoDeObra:bool,proveedor:text(),proveedorKey:key,proveedorUrl:text(4096),costoUnitario:number,proveedores:Object.freeze({type:'array',index:'$provider',max:30,item:provider}),localReference,referenciaCompra:reference,origenVentaItem:object(snapshot),sourceListId:key,saleLabel:text(4096),expenseExcluded:bool});
const required=Object.freeze(['linea','productoKey','codigo','descripcion','unidad','cantidadNecesaria','usarExistente','cantidadComprar','incluir','esManoDeObra','proveedor','proveedorKey','proveedorUrl','costoUnitario','proveedores','origenVentaItem']);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function fail(path){const safe=path.split('.').map(p=>/^[A-Za-z0-9_$-]{1,80}$/.test(p)?p:'campo_no_admitido').join('.');throw Object.assign(Error('El material requiere revisión: '+safe+'.'),{code:'SV_PURCHASE_MATERIAL_REVIEW',path:safe});}
function validate(value,schema,path){
 if(value===null&&schema.nullable)return;
 switch(schema.type){
 case 'object':if(!plain(value))fail(path);for(const field of Object.keys(value)){if(!Object.hasOwn(schema.fields,field))fail(path+'.'+field);validate(value[field],schema.fields[field],path+'.'+field);}return;
 case 'array':if(!Array.isArray(value)||value.length>schema.max||Object.keys(value).length!==value.length)fail(path);for(let i=0;i<value.length;i++){if(!Object.hasOwn(value,i))fail(path+'.'+i);validate(value[i],schema.item,path+'.'+i);}return;
 case 'boolean':if(typeof value!=='boolean')fail(path);return;
 case 'number':if(typeof value!=='number'||!Number.isFinite(value)||value<schema.min)fail(path);return;
 case 'integer':if(!Number.isSafeInteger(value)||value<schema.min||(schema.max!==undefined&&value>schema.max))fail(path);return;
 case 'numeric':if(typeof value==='number'){if(!Number.isFinite(value)||value<schema.min)fail(path);}else if(typeof value!=='string'||value.length>64||!/^\d+(\.\d+)?$/.test(value)||!Number.isFinite(Number(value)))fail(path);return;
 case 'key':if(typeof value!=='string'||value.length>schema.max||!/^[-A-Za-z0-9_]*$/.test(value)||['__proto__','constructor','prototype'].includes(value))fail(path);return;
 case 'identity':if(typeof value==='number'){if(!Number.isSafeInteger(value)||value<0)fail(path);return;}return validate(value,key,path);
 case 'code':if(typeof value==='number'){if(!Number.isSafeInteger(value)||value<0)fail(path);return;}return validate(value,text(schema.max),path);
 case 'stamp':if(typeof value==='number'){if(!Number.isSafeInteger(value)||value<0)fail(path);return;}return validate(value,text(64),path);
 case 'line':if(typeof value==='number'){if(!Number.isSafeInteger(value)||value<0||value>9999)fail(path);return;}if(typeof value!=='string'||!/^[-A-Za-z0-9_:]{1,200}$/.test(value))fail(path);return;
 case 'mfix':if(typeof value!=='string'||!/^mfix_[a-f0-9]{32}$/.test(value))fail(path);return;
 case 'enum':if(!schema.values.includes(value))fail(path);return;
 case 'string':if(typeof value!=='string'||value.length>schema.max)fail(path);return;
 default:throw Error('Tipo de material sin implementar.');
 }
}
function canonical(value){if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';}
function validateMaterial(item,options={}){if(!plain(options)||Object.keys(options).some(k=>k!=='originalSaleItem'))fail('options');validate(item,object(fields),'material');for(const field of required)if(!Object.hasOwn(item,field))fail('material.'+field);const old=item.origenVentaItem,warranty=old.garantiaConfig;if(warranty&&(!Object.hasOwn(warranty,'estado')||(warranty.estado==='si'&&(!Number.isSafeInteger(warranty.meses)||warranty.meses<1))))fail('material.origenVentaItem.garantiaConfig');if((Object.hasOwn(old,'correccionMaterialId')||Object.hasOwn(old,'correccionMaterialOTKey'))&&(!old.correccionMaterialId||!old.correccionMaterialOTKey))fail('material.origenVentaItem.correccionMaterialId');if(Object.hasOwn(options,'originalSaleItem')){validate(options.originalSaleItem,object(snapshot),'originalSaleItem');if(canonical(item.origenVentaItem)!==canonical(options.originalSaleItem))fail('material.origenVentaItem');}return item;}
function scalarPaths(schema=object(fields),parts=[],out=[]){if(schema.type==='object'){for(const [field,next]of Object.entries(schema.fields))scalarPaths(next,[...parts,field],out);}else if(schema.type==='array')scalarPaths(schema.item,[...parts,schema.index],out);else out.push(Object.freeze({parts:Object.freeze(parts),schema}));return out;}
module.exports=Object.freeze({validateMaterial,fields,provider,localReference,reference,snapshot:Object.freeze(snapshot),scalarPaths:()=>Object.freeze(scalarPaths())});
