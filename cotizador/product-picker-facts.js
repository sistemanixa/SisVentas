'use strict';
const M=require('./product-picker-search-model'),Money=require('./commercial-models/commercial-money.v1'),DistribMoney=require('./commercial-models/distribuidora-money');
const fail=message=>Object.assign(Error(message),{code:'SV_PRODUCT_PICKER_QUOTE_REVIEW',statusCode:409});
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
function providerKey(p){const keys=['proveedorKey','proveedorFbKey','fbKey'].filter(k=>p?.[k]!=null).map(k=>p[k]);if(!keys.length||keys.some(v=>!M.key(v))||new Set(keys).size!==1)return null;return keys[0];}
function offers(product){const list=Array.isArray(product.proveedores)?product.proveedores:[];if(list.length>32)throw fail('La cantidad de ofertas excede la verificación acotada.');return list.filter(o=>o&&o.activo!==false).map((offer,index)=>({offer,index,providerKey:providerKey(offer),offerKey:'offer_'+M.digest([index,providerKey(offer),offer.urlOferta||offer.url||'',offer.codigo||offer.codWeb||'']).slice(0,32)}));}
function usd(offer){const c=offer.conversion||{},currency=String(offer.monedaOriginal||c.monedaOriginal||'').toUpperCase(),value=Number(offer.precioOriginal??c.precioOriginal);if(currency==='USD'&&positive(value))return value;return positive(Number(offer.precioUsdReferencia))?Number(offer.precioUsdReferencia):null;}
function date(offer){const value=offer.actualizado||offer.fechaActualizacionPrecio||offer.fechaActualizacion;if(value==null||value==='')return null;if(typeof value==='number'&&Number.isSafeInteger(value)&&value>0){const d=new Date(value);if(Number.isFinite(d.getTime()))return d.toISOString();}if(typeof value!=='string'||value.length>32||/[\u0000-\u001f\u007f]/.test(value))throw fail('La fecha del precio requiere revisión.');return value;}
function link(offer){const value=offer.urlOferta||offer.url;if(typeof value!=='string'||value.length>4096||/[\u0000-\u0020\u007f]/.test(value))return null;try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?value:null;}catch{return null;}}
function warranty(c){if(c?.estado==='no')return{state:'no'};if(c?.estado!=='si'||!Number.isInteger(c.meses)||c.meses<1||c.meses>120||!['entrega','instalacion'].includes(c.inicio))return{state:'sin_definir'};return{state:'si',months:c.meses,start:c.inicio,serialRequired:c.serie===true};}
function publicEligible(product,catalog){return product?.categoria==='COMPRAS PARAGUAY'&&M.active(product)&&!M.labor(product)&&product.catalogoVisible!==false&&catalog&&positive(catalog.precioUSD)&&catalog.precioUSD<=1e9;}
function method(offer,master){const key=providerKey(offer);if(key==='referencia-de-valor')return'local';const country=String(master?.pais||offer?.pais||'').trim(),name=String(master?.nombre||offer?.nombre||'');let foreign=/paraguay|flytec/i.test(country+' '+name)||!!country&&!/^(argentina|ar|arg)$/i.test(country);try{foreign=foreign||/\.py$/i.test(new URL(offer.url||master?.url||'').hostname);}catch{}return foreign?'exterior':'local';}
function convert(priced,currency,basis){if(!positive(priced.quoteAmount)&&priced.quoteAmount!==0||!['ARS','USD'].includes(priced.quoteCurrency))throw fail('Falta un precio de venta canónico.');let amount=priced.quoteAmount;if(currency!==priced.quoteCurrency){if(!positive(priced.exchangeRate)||!['oficial','blue','mep','venta'].includes(priced.exchangeRateKind))throw fail('Falta la cotización vigente.');amount=currency==='ARS'?priced.unitPriceARS:priced.quoteAmount/priced.exchangeRate;}if(!Number.isFinite(amount)||amount<0)throw fail('El importe no es válido.');return{amount,currency,basis,...(currency!==priced.quoteCurrency?{rate:priced.exchangeRate,rateKind:priced.exchangeRateKind}:{})};}
async function build({consumer,options,product,productKey,offerKey,read,quoteProduct}){
 const snapshots=new Map(),get=async path=>{if(!snapshots.has(path))snapshots.set(path,structuredClone(await read(path)));return snapshots.get(path);};
 const context={tipoCambioConfig:await get('sisventas/config/tipoCambio'),preferences:await get('sisventas/config/preferencias'),legacyExchangeRate:null};
 const selection={productKey};let quote,incorporation,display;
 if(consumer==='compra-manual'){
 if(!M.key(options.providerKey)||options.productKey&&options.productKey!==productKey||offerKey!==undefined&&offerKey!==null)throw fail('La selección manual requiere el proveedor y producto previstos.');
 const master=await get('sisventas/proveedores/'+options.providerKey);
 if(!master||master.activo===false)throw fail('El proveedor ya no está activo.');
 const name=String(master.nombre||'');if(!name||name.length>160)throw fail('La identidad del proveedor cambió.');
 const matches=offers(product).filter(x=>x.providerKey===options.providerKey);
 if(!matches.length)throw Object.assign(Error('El proveedor no está vinculado al producto.'),{code:'SV_PRODUCT_PICKER_PROVIDER_MISSING',statusCode:409});
 if(matches.length!==1)throw fail('La oferta del proveedor requiere revisión.');
 quote=null;incorporation={providerKey:options.providerKey};
 if(matches.length===1){const priced=await quoteProduct(product,context,{allowLabor:true,requirePrice:false,requireCost:false,selectedOffer:matches[0].offer});if(positive(priced.selectedUnitCostARS))quote={amount:priced.selectedUnitCostARS,currency:'ARS',basis:'unit-cost'};}
 }else if(['compra-exterior'].includes(consumer)){
 if(options.productKey&&options.productKey!==productKey)throw fail('Elegí una oferta del producto previsto.');
 const list=offers(product),matches=consumer==='compra-manual'?list.filter(x=>x.providerKey===options.providerKey):offerKey?list.filter(x=>x.offerKey===offerKey&&(!options.providerKey||x.providerKey===options.providerKey)):[];
 const chosen=matches.length===1?matches[0]:null;
 if(!chosen?.providerKey||chosen.offer.disponibilidadProveedor==='sin_stock'||offerKey&&chosen.offerKey!==offerKey)throw fail('Elegí una oferta de proveedor inequívoca y disponible.');
 const master=await get('sisventas/proveedores/'+chosen.providerKey);if(!master||master.activo===false)throw fail('El proveedor ya no está activo.');
 const name=String(master.nombre||'');if(!name||name.length>160)throw fail('La identidad del proveedor cambió.');
 const priced=await quoteProduct(product,context,{allowLabor:consumer==='compra-manual',requirePrice:false,requireCost:false,selectedOffer:chosen.offer});
 if(!positive(priced.selectedUnitCostARS))throw fail('No hay un costo verificado. Podés ingresar uno explícitamente por el circuito manual.');
 if(consumer==='compra-manual'){quote={amount:priced.selectedUnitCostARS,currency:'ARS',basis:'unit-cost'};incorporation={providerKey:chosen.providerKey};}
 else{
 const selectedMethod=method(chosen.offer,master),external=selectedMethod==='exterior',amount=external?usd(chosen.offer):priced.selectedUnitCostARS;if(options.method&&options.method!==selectedMethod)throw fail('La oferta ya no pertenece al método seleccionado.');
 if(!positive(amount)||external&&String(product.unidad).toLowerCase()==='metro'&&Number(product.metrosPorPresentacion||product.cantidadPorPresentacion||product.contenidoPresentacion)>1)throw fail('La oferta no tiene un precio unitario de origen inequívoco.');
 const offerLink=link(chosen.offer),offerCode=String(chosen.offer.codigo||chosen.offer.codWeb||product.codigo||'');if(!offerLink||!offerCode||offerCode.length>160)throw fail('La oferta requiere enlace y código exactos.');
 let localReference=null;for(const local of list.filter(x=>x.offer.disponibilidadProveedor!=='sin_stock'&&x.providerKey)){const provider=await get('sisventas/proveedores/'+local.providerKey);if(!provider||provider.activo===false||!provider.pais||!/^(argentina|ar|arg)$/i.test(provider.pais))continue;const cost=await quoteProduct(product,context,{allowLabor:false,requirePrice:false,requireCost:false,selectedOffer:local.offer});if(positive(cost.selectedUnitCostARS)&&(!localReference||cost.selectedUnitCostARS<localReference.amount))localReference={amount:cost.selectedUnitCostARS,currency:'ARS',providerKey:local.providerKey,providerName:String(provider.nombre||''),priceDate:date(local.offer)};}
 quote={amount,currency:external?'USD':'ARS',basis:'unit-cost'};selection.offerKey=chosen.offerKey;incorporation={providerKey:chosen.providerKey,providerName:name,method:selectedMethod,priceDate:date(chosen.offer),converted:!external&&usd(chosen.offer)!==null,localReference,offerLink,offerCode};
 }
 }else if(consumer==='distribuidora-comprobante'){
 const catalog=await get('sv_catalogo_publico/'+productKey);if(!publicEligible(product,catalog))throw fail('El producto no está habilitado en el catálogo público.');const rate=Number(context.tipoCambioConfig?.[context.tipoCambioConfig?.dolarConversion||'oficial']||context.tipoCambioConfig?.oficial||context.tipoCambioConfig?.blue||context.tipoCambioConfig?.mep)||0;
 const amount=options.currency==='USD'?catalog.precioUSD:positive(rate)?Math.round((catalog.precioUSD*rate+Number.EPSILON)*100)/100:null;if(!positive(amount))throw fail('No hay precio de catálogo en esta moneda.');quote={amount,currency:options.currency,basis:'unit-sale',...(options.currency==='ARS'?{rate,rateKind:context.tipoCambioConfig?.dolarConversion||'oficial'}:{})};incorporation={warranty:warranty(product.garantiaConfig)};display={code:String(product.codigo||productKey),name:String(catalog.nombre||'Producto'),unit:'Unidad'};if(Object.values(display).some(v=>!v||v.length>256))throw fail('La identidad pública requiere revisión.');
 }else{
 const priced=await quoteProduct(product,context,{allowLabor:!['ot-adicional','ot-correccion'].includes(consumer),requirePrice:consumer!=='kits',requireCost:consumer==='kits'});
 if(consumer==='kits'){if(!Number.isFinite(priced.unitCostARS)||priced.unitCostARS<0)throw fail('El componente no tiene costo canónico.');quote={amount:priced.unitCostARS,currency:'ARS',basis:'unit-cost'};}
 else if(consumer==='distribuidora-lista'){
 const publicCatalog=await get('sv_catalogo_publico/'+productKey);if(!publicEligible(product,publicCatalog))throw fail('El producto ya no está publicado para esta lista.');display={code:String(product.codigo||productKey),name:String(publicCatalog.nombre||'Producto'),unit:'Unidad'};if(Object.values(display).some(v=>!v||v.length>256))throw fail('La identidad pública requiere revisión.');
 if(product.categoria!=='COMPRAS PARAGUAY'||!M.active(product)||M.labor(product))throw fail('El producto no pertenece a esta lista.');const amounts=DistribMoney.saleAmounts({precioARS:priced.unitPriceARS,precioOrigen:priced.precioOrigen,monedaOrigen:priced.monedaOrigen},product.iva,priced.exchangeRate);if(!positive(amounts.usd))throw fail('No hay PVP USD vigente para la lista.');quote={amount:amounts.usd,currency:'USD',basis:'unit-sale'};
 const list=offers(product),selected=list.find(x=>x.offer.favorito===true)||list.find(x=>x.offer.nombre===product.proveedor)||list.find(x=>usd(x.offer)!==null);let providerReference=null;if(selected?.providerKey&&positive(usd(selected.offer))){const master=await get('sv_catalogo_proveedores/'+selected.providerKey);if(master&&master.activo!==false&&typeof master.nombre==='string')providerReference={amount:usd(selected.offer),currency:'USD',providerKey:selected.providerKey,providerName:master.nombre,priceDate:date(selected.offer)};}incorporation={providerReference};
 }else quote=convert(priced,options.currency,'unit-sale');
 if(['venta','presupuesto','asistente'].includes(consumer))incorporation={itemType:M.labor(product)?'labor':'product',cost:priced.costKnown===true?{state:'known',unitARS:priced.unitCostARS,version:1,origin:'catalogo_verificado'}:{state:'pending'}};
 }
 for(const[path,before]of snapshots)if(M.digest(await read(path))!==M.digest(before))throw fail('Las condiciones comerciales cambiaron durante la lectura.');
 return{selection,quote,...(incorporation?{incorporation}:{}),...(display?{display}:{})};
}
module.exports=Object.freeze({build,offers,providerKey,usd,warranty,publicEligible,convert,method});
