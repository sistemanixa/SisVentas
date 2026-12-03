'use strict';
// Development-only sync. Runtime pricing is static JavaScript, never an app evaluator.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const {readActiveApp}=require('../test/helpers/active-app');
const {functionSource}=require('../test/helpers/app-functions.cjs');
const names=['margenProductoDefault','obtenerDolarReferenciaProducto','esProveedorTecnoprices','normalizarUrlProveedorProducto','alicuotaIvaProveedorProducto','factorIvaProveedorProducto','costoEnvioProveedorProducto','costoRealProveedorProducto','costoUnitarioProveedorProducto','costoUnitarioProveedorPrincipalProducto','precioVentaDesdeCostoUnitarioProducto','_primerNumeroPositivoProducto','_costoRaizProductoSinAuditar','_proveedorPrincipalProductoSinReconciliar','_costoProveedorProductoSinAuditar','_tiposCambioAuditoriaProducto','_relacionCercanaProducto','_migracionConfirmadaActualizador20260721','_migracionGeneralActualizador20260721','detectarProductoArsDuplicadoPorDolar','detectarPrecioLegacyMonedaProducto','precioGremioARSDesdeProducto','precioVentaCanonicoProducto','_precioVentaRazonableRespectoCosto','detectarVentaArsDuplicadaPorDolar','urlFavoritaProducto','proveedorProductoEsFavorito','proveedoresVinculadosProducto','productosProveedoresV3Invocar','esProductoManoDeObra','metrosPorPresentacionProducto'];
const source=readActiveApp().source;
const constants=source.match(/var _PRECIOS_CONTAMINADOS_CONFIRMADOS_20260721 = \{[\s\S]*?\n\};/)[0];
const bodies=names.map(functionSource).join('\n\n');
const v3=fs.readFileSync(path.join(root,'js/v3/product-provider-read-model.js'),'utf8').replaceAll('\r\n','\n');
const isLabor=v3.match(/^  function isLabor\(product\) \{[\s\S]*?^  \}/m)[0];
const template=String.raw`'use strict';
// Generated from the active application's canonical functions by
// scripts/sync-ot-product-quote-model.cjs. Do not edit extracted function bodies.
const crypto=require('node:crypto');
const Money=require('./commercial-money.v1.js');
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
function canonical(value){if(value===null)return 'null';if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(plain(value))return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);}
function clean(value,depth=0){if(depth>20)throw fail('La cotización supera la profundidad permitida.');if(value==null||typeof value==='string'||typeof value==='boolean')return value;if(typeof value==='number'&&Number.isFinite(value))return value;if(Array.isArray(value))return value.map(v=>clean(v,depth+1));if(!plain(value))throw fail('Los datos de cotización no son válidos.');const out={};for(const[k,v]of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(k)||v===undefined)throw fail('Los datos de cotización no son válidos.');out[k]=clean(v,depth+1);}return out;}
function fail(message){return Object.assign(Error(message),{code:'SV_OT_PRODUCT_QUOTE_UNAVAILABLE',statusCode:409});}
function quoteProduct(product,context={}){
 if(!plain(product)||!plain(context))throw fail('Falta el producto original para cotizar.');
 if(Object.keys(context).some(k=>!['tipoCambioConfig','preferences','legacyExchangeRate','providers'].includes(k)))throw fail('El contexto de cotización no es válido.');
 const snapshot=clean({product,tipoCambioConfig:context.tipoCambioConfig??{},preferences:context.preferences??{},legacyExchangeRate:context.legacyExchangeRate??null,providers:context.providers??[]});
 if(!plain(snapshot.tipoCambioConfig)||!plain(snapshot.preferences)||!Array.isArray(snapshot.providers))throw fail('El contexto de cotización no es válido.');
 const p=snapshot.product;
 const proveedoresData=snapshot.providers;
 const window={TIPO_CAMBIO_CONFIG:snapshot.tipoCambioConfig,_margenProductoDefault:snapshot.preferences.margenProductoDefault,_tipoCambioActual:snapshot.legacyExchangeRate,SVCommercialMoney:Money,SisVentas:{V3Bridge:{invoke:(adapter,method,args,fallback)=>adapter==='productosProveedores'&&method==='isLabor'?isLabor(args[0]):typeof fallback==='function'?fallback():fallback}}};
 function text(value){return String(value==null?'':value).trim();}
 function normalized(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-AR');}
__V3__
__CONSTANTS__
__BODIES__
 const exchange=obtenerDolarReferenciaProducto();
 if(!(exchange.valor>0)||!Number.isFinite(exchange.valor))throw Object.assign(Error('Falta una cotización de dólar válida para verificar el precio del producto.'),{code:'SV_OT_PRODUCT_QUOTE_UNAVAILABLE',statusCode:409});
 if(p.activo===false||p.eliminado===true||String(p.estado||'').toLowerCase()==='inactivo')throw fail('El producto seleccionado no está activo.');
 if(esProductoManoDeObra(p))throw fail('La corrección de materiales no admite servicios ni mano de obra.');
 const price=precioVentaCanonicoProducto(p),cost=precioGremioARSDesdeProducto(p);
 const explicitZero=(fields)=>fields.some(k=>own(p,k)&&(typeof p[k]==='number'||typeof p[k]==='string'&&p[k].trim()!=='')&&Number(p[k])===0);
 if(!Number.isFinite(price.precioARS)||price.precioARS<0||price.precioARS===0&&!explicitZero(['ventaARS','precioArsPublicadoVenta','venta','precio_venta','precioVenta']))throw fail('Falta confirmar el precio del producto seleccionado.');
 if(!Number.isFinite(cost)||cost<0||cost===0&&!explicitZero(['compraARS','precioGremio','compra','precioArsPublicado']))throw fail('Falta confirmar el costo del producto seleccionado.');
 return Object.freeze({unitPriceARS:price.precioARS,unitCostARS:cost,monedaOrigen:price.monedaOrigen,inputHash:crypto.createHash('sha256').update(canonical(snapshot)).digest('hex')});
}
module.exports=Object.freeze({quoteProduct,sourceFunctions:Object.freeze(__NAMES__),sourceDigest:'__DIGEST__'});
`;
const output=template.replace('__V3__',isLabor).replace('__CONSTANTS__',constants).replace('__BODIES__',bodies).replace('__NAMES__',JSON.stringify(names)).replace('__DIGEST__',crypto.createHash('sha256').update(constants+'\n'+bodies+'\n'+isLabor).digest('hex'));
const target=path.join(root,'cotizador/commercial-models/ot-product-quote.v1.js');
if(process.argv.includes('--check')){if(fs.readFileSync(target,'utf8').replaceAll('\r\n','\n')!==output)throw Error('El cálculo compartido no coincide con la aplicación activa.');console.log('Canonical OT pricing source matches active application');}
else{fs.writeFileSync(target,output);console.log('Generated '+names.length+' canonical functions');}
module.exports={names};
