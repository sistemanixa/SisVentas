'use strict';
// Explicit point-read port for extracted confirmation-flow tests. It does not
// test Firebase transport; product-picker-save-points covers the real reader.
module.exports=function install(context,{products}){
 const pointsByKey=new Map(products.map(p=>[p.fbKey,Object.freeze({...p})]));
 const checks=new WeakMap();
 const state=()=>JSON.stringify([context.currentUserUid,context.fbAuth?.currentUser?.uid,context.currentRole,context._svOperacionesSesionEpoch,context.PERMISOS_ROLES?.[context.currentRole]?.indiceRevision]);
 const rowsState=rows=>JSON.stringify(rows.map(row=>[row.dataset,...['.prod-sel-cod','.price','.qty','.disc'].map(s=>{const n=row.querySelector(s);return[n?.value,n?.textContent];})]));
 context._svFreshProductPoints=async(rows,operation)=>{
  if(!['ventas.crear','ventas.editar'].includes(operation)||context.tienePermiso(operation)!==true)throw Error('Permiso de venta no disponible');
  const before=state(),signature=rowsState(rows),map=new Map();
  for(const row of rows){const p=pointsByKey.get(row.dataset.productoFbKey);if(!p||p.activo!==true||p.codigo!==row.querySelector('.prod-sel-cod')?.textContent)throw Error('Producto de fixture no acreditado');map.set(p.fbKey,p);}
  checks.set(map,()=>{if(before!==state()||signature!==rowsState(rows)||context.tienePermiso(operation)!==true)throw Error('Los permisos o productos cambiaron');});
  return map;
 };
 context._svAssertProductPoints=points=>{const check=checks.get(points);if(!check)throw Error('Point map ajeno');check();};
};
