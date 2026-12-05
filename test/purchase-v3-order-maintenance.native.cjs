'use strict';
const test=require('node:test'),a=require('node:assert/strict'),H=require('./helpers/purchase-native-runtime.cjs'),r=H.prerequisites();
test('manual edit, send, pending cancellation and draft deletion preserve unrelated physical stock',{timeout:180000,skip:r.missing.length?r.missing.join('; '):false},async t=>{
 const f=await H.create({originals:{productos:{product:{codigo:'P1',nombre:'Producto ficticio',activo:true}},proveedores:{provider:{nombre:'Proveedor ficticio',activo:true}},inventario_operativo:{product:{general:3,reservado:1,enCompra:0,consumido:2}}}});
 try{const input={number:'OC-20001',date:'2026-12-05',providerKey:'provider',items:[{productKey:'product',quantity:2,unitCost:10}]},first=await f.commit('manual-order',input),key=f.raw.require('./purchase-manual-order-plan').newKey(first.operationId),path='sisventas/ordenes/'+key;
  await f.commit('edit-order',{...input,orderKey:key,items:[{productKey:'product',quantity:3,unitCost:11}]},path);a.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),3);
  await f.commit('order-status',{orderKey:key,status:'enviada'},path);a.equal(await f.native.get(path+'/estado'),'enviada');
  await f.commit('order-status',{orderKey:key,status:'cancelada'},path);a.equal(await f.native.get(path+'/estado'),'cancelada');a.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),0);
  const second=await f.commit('manual-order',{...input,number:'OC-20002'}),secondKey=f.raw.require('./purchase-manual-order-plan').newKey(second.operationId),secondPath='sisventas/ordenes/'+secondKey;
  await f.commit('order-delete',{orderKey:secondKey},secondPath);a.equal(await f.native.get(secondPath),null);a.equal(await f.native.get('sisventas/inventario_operativo/product/enCompra'),0);
  for(const [field,value]of Object.entries({general:3,reservado:1,consumido:2}))a.equal(await f.native.get('sisventas/inventario_operativo/product/'+field),value);a.equal(f.metrics.sdkBusinessCommits,6);
 }finally{t.diagnostic(JSON.stringify(await f.close()));}
});
