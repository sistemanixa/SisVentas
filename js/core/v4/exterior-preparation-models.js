/* Canonical source bundle: presentation planning only; no IO or authorization. */
(function(root){'use strict';const defs={"cotizador/purchase-catalog-policy.js":function(module,exports,require){
'use strict';
// Canonical ProductProviderReadModel.isLabor classification, kept in parity tests.
const normalized=value=>String(value??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-AR');
function isLabor(product){
 product=product||{};
 const explicit=product.esManoDeObra===true||product.esManoDeObra===1||normalized(product.esManoDeObra)==='true'||product.esManoObra===true||product.esManoObra===1||normalized(product.esManoObra)==='true';
 if(explicit)return true;
 const category=normalized(product.categoria||product.catId||product.tipoProducto),name=normalized(product.nombre||product.descripcion);
 return category.includes('mano de obra')||/^mano de obra\b/.test(name);
}
module.exports=Object.freeze({isLabor});

},"cotizador/commercial-models/purchase-sale-material-item.v1.js":function(module,exports,require){
'use strict';
// Generated from active providersFor/buildMaterialItem and the frozen local quote functions.
// Strict FK admission excludes the legacy by-name branch before these functions run.
const Catalog=require('../purchase-catalog-policy');
function build({item,index,product,providers,context={},stamp,actor}){
 if(!product||!Array.isArray(product.proveedores)||!product.proveedores.length||!Array.isArray(providers)||!Number.isSafeInteger(stamp)||typeof actor!=='string')throw Error('Falta verificar la cotización del material.');
 const snapshot=JSON.parse(JSON.stringify({item,product,providers})),proveedoresData=snapshot.providers;
 product=snapshot.product;item=snapshot.item;
 const Date={now:()=>stamp},window={proveedoresData,currentUserUid:actor};
 function findProduct(){return product;}
 function isLabor(product,original){return product?Catalog.isLabor(product):Catalog.isLabor(original);}
 function proveedoresVinculadosProducto(p) {
  p = p || {};
  if (Array.isArray(p.proveedores) && p.proveedores.length) {
    return p.proveedores.map(function(pv) { return Object.assign({}, pv || {}); });
  }
  var nombreLegacy = String(p.proveedor || p.nom_prov || '').trim();
  var urlLegacy = normalizarUrlProveedorProducto(p.codWeb || p.urlProveedor || p.url || '');
  if (!nombreLegacy && !urlLegacy) return [];
  var maestro = (proveedoresData || []).find(function(prov) {
    return String((prov && prov.nombre) || '').trim().toLowerCase() === nombreLegacy.toLowerCase();
  });
  return [{
    nombre: nombreLegacy || (maestro && maestro.nombre) || 'Proveedor',
    proveedorKey: (maestro && (maestro.fbKey || maestro.key || maestro.id)) || '',
    precio: parseFloat(p.precioArsPublicado || p.precioGremio || p.compraARS || p.compra || 0) || 0,
    precioArsPublicado: parseFloat(p.precioArsPublicado || p.precioGremio || p.compraARS || p.compra || 0) || 0,
    costoRealArs: precioGremioARSDesdeProducto(Object.assign({},p,{proveedores:[],unidad:''})) * (String(p.unidad || '').toLowerCase() === 'metro' ? metrosPorPresentacionProducto(p) : 1),
    sinIva: !!p.sinIva,
    url: urlLegacy,
    actualizado: p.fechaActualizacionPrecio || '',
    actualizadoEn: parseFloat(p.precioActualizadoEn || p.actualizadoEn || 0) || 0,
    actualizadoOrigen: 'legacy'
  }];
}

function origenProveedorProducto(pv) {
  pv = pv || {};
  var key = String(pv.proveedorKey || pv.proveedorFbKey || '');
  if (key === 'referencia-de-valor') return {exterior:false,etiqueta:'Referencia local · ARS'};
  var maestro = (proveedoresData || []).find(function(p) {
    return key ? String(p.fbKey || p.key || p.id || '') === key : String(p.nombre || '').trim().toLowerCase() === String(pv.nombre || '').trim().toLowerCase();
  }) || {};
  var pais = String(maestro.pais || pv.pais || '').trim();
  var paraguay = /paraguay|flytec/i.test(pais + ' ' + (maestro.nombre || pv.nombre || ''));
  try { paraguay = paraguay || /\.py$/i.test(new URL(pv.url || maestro.url || '').hostname); } catch(e) {}
  var exterior = paraguay || (!!pais && !/^(argentina|ar|arg)$/i.test(pais));
  var moneda = String(maestro.monedaPrecios || pv.monedaPublicada || pv.monedaPrecio || (paraguay ? 'USD' : 'ARS')).split(' ')[0].toUpperCase();
  return {exterior:exterior, etiqueta:(paraguay ? 'Paraguay' : pais || 'Exterior') + ' · ' + moneda};
}

function providerMaster(name, key) {
    var list = window.proveedoresData || [];
    return list.find(function (p) {
      return (key && (p.fbKey === key || p.id === key)) || String(p.nombre || '').trim().toLowerCase() === String(name || '').trim().toLowerCase();
    }) || null;
  }

function providersFor(product) {
    if (!product) return [];
    var raw = typeof window.proveedoresVinculadosProducto === 'function'
      ? window.proveedoresVinculadosProducto(product)
      : (Array.isArray(product.proveedores) ? product.proveedores : []);
    var seen = {};
    return raw.map(function (pv) {
      pv = Object.assign({}, pv || {});
      var name = String(pv.nombre || pv.proveedor || '').trim();
      var master = providerMaster(name, pv.proveedorKey);
      var cost = parseFloat(pv.costoRealArs) || ((parseFloat(pv.precioArsPublicado || pv.precio) || 0) * (pv.sinIva ? 1.21 : 1));
      var status = String(pv.disponibilidadProveedor || pv.disponibilidad || pv.estadoStock || '').toLowerCase();
      var statusText = String(pv.disponibilidadProveedorTexto || pv.disponibilidadTexto || 'No verificado');
      var unavailable = status === 'sin_stock' || status === 'no_disponible' || /sin stock|agotado|no disponible/i.test(statusText);
      return {
        nombre: (master && master.nombre) || name,
        proveedorKey: (master && (master.fbKey || master.id)) || pv.proveedorKey || '',
        proveedorRegistrado: !!master,
        costo: Math.round(cost * 100) / 100,
        disponible: !unavailable,
        estado: statusText,
        url: pv.url || '',
        codigoProveedor: String(pv.codigoProveedor||pv.codigoProductoProveedor||pv.skuProveedor||pv.codigo||pv.sku||'').trim(),
        actualizado: pv.actualizado || '',
        exterior: typeof window.origenProveedorProducto==='function' ? !!window.origenProveedorProducto(Object.assign({},master||{},pv)).exterior : /paraguay|flytec|nissei/i.test(name),
        activo: !master || master.activo!==false,
        usd: String(pv.monedaOriginal||'').toUpperCase()==='USD'&&Number(pv.precioOriginal)>0?Number(pv.precioOriginal):Number(pv.dolarUsado)>0&&Number(pv.precioArsPublicado||pv.precio)>0?Number(pv.precioArsPublicado||pv.precio)/Number(pv.dolarUsado):0,
        usdConverted: !(String(pv.monedaOriginal||'').toUpperCase()==='USD'&&Number(pv.precioOriginal)>0)
      };
    }).filter(function (pv) {
      var k = String(pv.proveedorKey || pv.nombre).toLowerCase();
      if (!pv.nombre || !pv.proveedorRegistrado || seen[k]) return false;
      seen[k] = true;
      return true;
    }).sort(function (a, b) {
      if (a.disponible !== b.disponible) return a.disponible ? -1 : 1;
      if (!a.costo) return 1;
      if (!b.costo) return -1;
      return a.costo - b.costo;
    });
  }

function safeProviderUrl(value) {
    var url = String(value || '').trim();
    return /^https?:\/\//i.test(url) ? url : '';
  }

function buildMaterialItem(item, index) {
    var product = findProduct(item);
    var providers = providersFor(product);
    var sourceProvider=item.proveedorCompraKey||item.proveedorKey||item.proveedorCompraRealKey;
    var sourceName=item.proveedorCompra||item.proveedor||'';
    var recommended = providers.find(function(p){return sourceProvider&&p.proveedorKey===sourceProvider||sourceName&&p.nombre===sourceName;}) || providers.find(function(p){return item.origenCompra&&!/^(argentina|local|nacional)$/i.test(item.origenCompra)&&p.exterior&&p.disponible;}) || providers.find(function (p) { return p.disponible && p.costo > 0; }) || providers.find(function (p) { return p.costo > 0; }) || null;
    var qty = parseFloat(item.qty || item.cantidad || item.cant || 1) || 1;
    var labor = isLabor(product, item);
    var code = item.cod || item.codigo || (product && product.codigo) || '';
    return {
      linea: index,
      productoKey: (product && product.fbKey) || item.productoKey || item.pid || '',
      codigo: code,
      descripcion: item.desc || item.nombre || item.descripcion || (product && product.nombre) || '',
      unidad: item.unidad || (product && product.unidad) || 'Unidad',
      cantidadNecesaria: qty,
      usarExistente: 0,
      cantidadComprar: labor ? 0 : qty,
      incluir: !labor,
      esManoDeObra: labor,
      proveedor: recommended ? recommended.nombre : '',
      proveedorKey: recommended ? recommended.proveedorKey : '',
      proveedorUrl: recommended ? safeProviderUrl(recommended.url) : '',
      costoUnitario: recommended ? recommended.costo : 0,
      proveedores: providers,
      localReference: (function(){var p=providers.filter(p=>p.exterior===false&&p.activo!==false&&p.costo>0).sort((a,b)=>Number(b.disponible)-Number(a.disponible)||a.costo-b.costo)[0];return p?{amount:p.costo,currency:'ARS',basis:'current',capturedAt:Date.now(),capturedBy:window.currentUserUid||'',providerKey:p.proveedorKey,provider:p.nombre,priceDate:p.actualizado||''}:null;})(),
      referenciaCompra: recommended?{amount:recommended.exterior?recommended.usd:recommended.costo,currency:recommended.exterior?'USD':'ARS',provider:recommended.nombre,providerKey:recommended.proveedorKey,date:recommended.actualizado||''}:null,
      origenVentaItem: item
    };
  }
 window.proveedoresVinculadosProducto=proveedoresVinculadosProducto;window.origenProveedorProducto=origenProveedorProducto;
 return buildMaterialItem(item,index);
}
module.exports=Object.freeze({build,sourceDigest:'1e5e78ee69646a2d3a6ff439d4781a64ac58fcf5e552ea02290eb1c9134027d0'});

},"cotizador/commercial-models/purchase-sale-preparation-model.v1.js":function(module,exports,require){
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchasePreparationModel=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const copy=v=>JSON.parse(JSON.stringify(v)),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
 const fail=()=>Object.assign(Error('La venta o sus materiales cambiaron. Revisá la preparación antes de continuar.'),{code:'SV_PURCHASE_PREPARATION_REVIEW'});
 function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
 function quantity(item){const values=['qty','cantidad','cant'].filter(f=>item[f]!==undefined).map(f=>Number(item[f]));if(!values.length||values.some(n=>!Number.isFinite(n)||n<=0)||values.some(n=>n!==values[0]))throw fail();return values[0];}
 // A lineage/snapshot builder. It does NOT authorize the caller or certify provider
 // prices: admission must use the authenticated fresh sale and trusted product rules.
 function plan({saleKey,sale,listKey,items,context}){
  if(!key(saleKey)||!plain(sale)||!Array.isArray(sale.items)||!sale.items.length||sale.items.length>200||!key(listKey)||listKey!==(sale.listaMaterialesId||'venta_'+saleKey)||['instalado','con_garantia'].includes(String(sale.estadoInst||'').toLowerCase())||(sale.ordenesCompraIds||[]).length||!Array.isArray(items)||!items.length||Object.keys(items).length!==items.length||!plain(context)||!/^LM-[0-9]{7}$/.test(context.numero||'')||!/^\d{4}-\d{2}-\d{2}$/.test(context.fecha||'')||!Number.isSafeInteger(context.ts)||context.ts<=0||typeof context.usuario!=='string'||context.usuario.length>200||typeof sale.cliente!=='string')throw fail();
  const allowed=['linea','productoKey','codigo','descripcion','unidad','cantidadNecesaria','usarExistente','cantidadComprar','incluir','esManoDeObra','proveedor','proveedorKey','proveedorUrl','costoUnitario','proveedores','localReference','referenciaCompra','origenVentaItem'];
  const indices=new Set();for(const item of items){
   if(!plain(item)||Object.keys(item).some(k=>!allowed.includes(k))||!Number.isInteger(item.linea)||item.linea<0||item.linea>=sale.items.length||indices.has(item.linea)||item.esManoDeObra!==false||item.incluir!==true||item.usarExistente!==0||!Number.isFinite(item.costoUnitario)||item.costoUnitario<0||!plain(item.origenVentaItem))throw fail();indices.add(item.linea);
   const original=sale.items[item.linea];if(!plain(original)||canonical(original)!==canonical(item.origenVentaItem)||item.cantidadNecesaria!==quantity(original)||item.cantidadComprar!==item.cantidadNecesaria||String(item.codigo||'')!==String(original.cod??original.codigo??item.codigo??''))throw fail();
   const technical=['productoKey','productoId','pid','fbKeyProducto'].filter(f=>original[f]!==undefined).map(f=>String(original[f]));if(technical.some(v=>v!==String(item.productoKey)))throw fail();
  }
  const list={numero:context.numero,origen:'venta',ventaId:sale.id||sale.numero||'',ventaFbKey:saleKey,cliente:sale.cliente,estado:'preparacion',items:copy(items),ordenesIds:[],fecha:context.fecha,ts:context.ts,usuario:context.usuario,audit:[{ts:context.ts,usuario:context.usuario,accion:'Lista creada desde la venta'}]};
  return {listKey,list,saleMetadata:{listaMaterialesId:listKey,compraEstado:'preparacion'},sourceLines:[...indices],sourcePath:'sisventas/ventas/'+saleKey};
 }
 return Object.freeze({plan});
});

}},cache=new Map();function load(id){if(cache.has(id))return cache.get(id).exports;const m={exports:{}};cache.set(id,m);if(!defs[id])throw Error('Missing canonical preparation dependency');defs[id](m,m.exports,r=>{const parts=id.split('/');parts.pop();for(const p of r.split('/'))if(p==='..')parts.pop();else if(p!=='.')parts.push(p);return load(parts.join('/')+'.js');});return m.exports;}const api=Object.freeze({catalog:load("cotizador/purchase-catalog-policy.js"),material:load("cotizador/commercial-models/purchase-sale-material-item.v1.js"),preparation:load("cotizador/commercial-models/purchase-sale-preparation-model.v1.js")});if(typeof module==='object'&&module.exports)module.exports=api;else root.SVExteriorPreparationModelsV4=api;})(globalThis);
