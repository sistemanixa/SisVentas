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
