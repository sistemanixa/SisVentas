(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.SVPurchaseExteriorPrepareInputs=factory();})(globalThis,function(){
 'use strict';
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const fail=m=>Object.assign(Error(m),{code:'SV_PURCHASE_PREPARATION_INPUT'});
 function create({material,catalog,readFresh,current,authorize,readContext}){
  if([material?.build,catalog?.isLabor,readFresh,current,authorize,readContext].some(f=>typeof f!=='function'))throw TypeError('Faltan puertos de materiales, autorización o numeración.');
  return async function prepareInputs({saleKey,sale,actor}){
   const check=()=>{if(!current(actor))throw fail('La sesión cambió.');};check();await authorize({actor,kind:'prepare-sale',saleKey});check();
   if(!key(saleKey)||!Array.isArray(sale?.items)||!sale.items.length||sale.items.length>200||Object.keys(sale.items).length!==sale.items.length)throw fail('Materiales inválidos.');
   const context=await readContext({saleKey,actor});check();
   if(!/^LM-\d{7}$/.test(context?.numero||'')||!/^\d{4}-\d{2}-\d{2}$/.test(context?.fecha||'')||!Number.isSafeInteger(context.ts)||context.ts<=0||typeof context.usuario!=='string'||!context.usuario||!key(actor?.uid))throw fail('Falta numeración y fecha verificadas.');
   const cache=new Map(),read=async p=>{check();if(!cache.has(p))cache.set(p,structuredClone(await readFresh(p)));check();const r=cache.get(p);if(!r||r._svSummary||r._svListSummary||r._svPagedSummary)throw fail('Falta el original del producto o proveedor.');return r;};
   const items=[];
   for(let index=0;index<sale.items.length;index++){
    const original=sale.items[index];if(!original||typeof original!=='object')throw fail('Material inválido.');
    const ids=['productoKey','productoId','pid','fbKeyProducto','productoFbKey','productKey'].filter(k=>original[k]!=null&&original[k]!=='').map(k=>original[k]);
    if(!ids.length||ids.some(id=>!key(id)||id!==ids[0]))throw fail('Producto ambiguo.');
    const quantities=['qty','cantidad','cant'].filter(k=>original[k]!==undefined).map(k=>Number(original[k]));if(!quantities.length||quantities.some(n=>!Number.isFinite(n)||n<=0||n!==quantities[0]))throw fail('Cantidad inválida.');
    const id=ids[0],product=await read('sisventas/productos/'+id);if(product.fbKey!=null&&product.fbKey!==id||product.activo===false)throw fail('Producto no disponible.');
    if(catalog.isLabor(product))continue;
    if(!Array.isArray(product.proveedores)||!product.proveedores.length||product.proveedores.length>30||Object.keys(product.proveedores).length!==product.proveedores.length)throw fail('Faltan proveedores vinculados.');
    const providers=[],seen=new Set(),names=new Set();
    for(const link of product.proveedores){if(!key(link?.proveedorKey)||seen.has(link.proveedorKey)||link.proveedorFbKey!=null&&link.proveedorFbKey!==link.proveedorKey)throw fail('Proveedor ambiguo.');seen.add(link.proveedorKey);
     const master=await read('sisventas/proveedores/'+link.proveedorKey),name=String(master.nombre||'').trim().toLowerCase();if(!name||names.has(name)||master.fbKey!=null&&master.fbKey!==link.proveedorKey||master.id!=null&&master.id!==link.proveedorKey)throw fail('Proveedor inválido.');names.add(name);providers.push({...master,fbKey:link.proveedorKey});
    }
    for(const link of product.proveedores){const name=String(link.nombre||link.proveedor||'').trim().toLowerCase(),other=providers.find(p=>p.nombre.trim().toLowerCase()===name);if(other&&other.fbKey!==link.proveedorKey)throw fail('Nombre de proveedor contradictorio.');}
    const built=material.build({item:structuredClone(original),index,product:{...product,fbKey:id},providers,stamp:context.ts,actor:actor.uid});
    const selected=built.proveedores?.find(p=>p.proveedorKey===built.proveedorKey);
    if(!selected||selected.activo===false||!selected.disponible||!Number.isFinite(built.costoUnitario)||built.costoUnitario<=0||selected.exterior&&!(selected.usd>0))throw fail('Falta una cotización verificable.');
    items.push(built);
   }
   check();if(!items.length)throw fail('No hay materiales comprables.');return {items,context:structuredClone(context)};
  };
 }
 return Object.freeze({create});
});
