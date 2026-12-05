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
