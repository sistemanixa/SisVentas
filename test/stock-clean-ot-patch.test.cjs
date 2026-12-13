'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const model=require('../js/core/stock-clean.v1');
const {build}=require('../js/core/stock-clean-ot-patch.v1');
const base='sisventas/ordenes_trabajo/ot';
const input={model,operationId:'op',otKey:'ot',cutId:'corte',authority:{uid:'admin',role:'admin',permissionRevision:4,accessVersion:null},
 actorName:'Admin ficticio',at:1000,kind:'delivery',original:{id:'OT-1',ventaFbKey:'venta',materiales:{0:{productoKey:'p',vendida:2,entregada:0,instalada:0,precio:99}}},
 inventory:{p:{general:5,stockFlowRevision:2}},lines:[{rowKey:'0',productKey:'p',quantity:2}]};
test('un patch incluye el remito existente, revisión, autoridad y movimiento físico',()=>{
 const patch=build(input);
 assert.equal(patch[base+'/stockTransition'].cutId,'corte');
 assert.deepEqual(patch[base+'/stockTransition'].authority,input.authority);
 assert.equal(patch[base+'/materiales/0/entregada'],2);
 assert.equal(patch[base+'/remitosEntrega/op'].items[0].cantidad,2);
 assert.equal(patch['sisventas/inventario_operativo/p/general'],3);
 assert.deepEqual(patch['sisventas/inventario_operativo/p/stockTransition'],{otKey:'ot',group:0,operationId:'op'});
 assert(!Object.keys(patch).some(path=>/reservado|asignaciones|precio/.test(path)));
});
test('rendición de cinco cantidades conserva stock y exige corte válido',()=>{
 const original={...input.original,materiales:{0:{productoKey:'p',vendida:2,entregada:2,instalada:0,enTecnico:2}}};
 const lines=[{rowKey:'0',productKey:'p',target:{instalada:1,devueltaPendiente:0,enTecnico:1,danada:0,faltante:0}}];
 const patch=build({...input,original,lines,kind:'custody'});
 assert.equal(patch[base+'/materiales/0/instalada'],1);
 assert(!Object.keys(patch).some(path=>path.startsWith('sisventas/inventario_operativo/')));
 assert.throws(()=>build({...input,cutId:''}),/corte/);
});
test('entrega de OT independiente conserva versión de acceso exacta y fecha única',()=>{
 const original={...input.original};delete original.ventaFbKey;
 const at={'.sv':'timestamp'},accessVersion='ab'.repeat(24);
 const patch=build({...input,original,at,authority:{...input.authority,accessVersion}});
 assert.equal(patch[base+'/stockTransition'].authority.accessVersion,accessVersion);
 assert.deepEqual(patch[base+'/stockTransition'].at,at);
 assert.deepEqual(patch[base+'/remitosEntrega/op'].fecha,at);
 assert.deepEqual(patch[base+'/materiales/0/entregadoEn'],at);
 assert.equal(Object.hasOwn(patch[base+'/remitosEntrega/op'].items[0],'ventaFbKey'),false);
 assert.throws(()=>build({...input,authority:{...input.authority,accessVersion:'arbitraria'}}),/sesión/);
});
test('el remito sigue el orden agrupado de slots y convierte la cantidad a número',()=>{
 const row=(productKey)=>({productoKey:productKey,vendida:2,entregada:0,instalada:0});
 const original={...input.original,materiales:{0:row('p'),1:row('q'),2:row('p')}};
 const inventory={...input.inventory,q:{general:3}};
 const lines=[{rowKey:'0',productKey:'p',quantity:'0.5'},{rowKey:'1',productKey:'q',quantity:1},{rowKey:'2',productKey:'p',quantity:'0.25'}];
 const patch=build({...input,original,inventory,lines});
 const items=patch[base+'/remitosEntrega/op'].items;
 assert.deepEqual(items.map(item=>[item.index,item.productoKey,item.cantidad]),[[0,'p',0.5],[2,'p',0.25],[1,'q',1]]);
 assert.deepEqual(items.map(item=>String(item.index)),patch[base+'/stockTransition'].lines.map(line=>line.rowKey));
});
