'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),M=require('../js/core/purchase-order-links.v1');
const fs=require('node:fs'),vm=require('node:vm');
const {prepareOrderDeletion}=require('../cotizador/purchase-order-delete-model');
const source=fs.readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8').replace(/\r\n/g,'\n');
const sale={id:'FIC',ordenesCompraIds:['remove','keep'],compraEstado:'recibida',total:123.45,pagos:[{monto:20}],items:[{qty:1,costo:10}]};
const list={ordenesIds:['remove','keep'],estado:'recibida',items:[{qty:2}]};
const order={fbKey:'remove',ventaFbKey:'s',listaMaterialesId:'l',estado:'pendiente',items:[]};
test('el único plan de eliminación conserva las otras órdenes y los importes',()=>{
 const before=structuredClone({order,sale,list});
 const {patch}=prepareOrderDeletion({order,sale,list,inventoryByKey:{}});
 assert.deepEqual(patch['sisventas/ventas/s'],{...sale,ordenesCompraIds:['keep']});
 assert.deepEqual(patch['sisventas/listas_materiales/l'],{...list,ordenesIds:['keep']});
 assert.equal(patch['sisventas/ordenes/remove'],null);
 assert.deepEqual({order,sale,list},before);
 assert.throws(()=>prepareOrderDeletion({order,sale:patch['sisventas/ventas/s'],list,inventoryByKey:{}}));
});
test('la vista conserva cambios concurrentes sin entregar una copia escribible',()=>{
 const current={...sale,ordenesCompraIds:['remove','keep','concurrent'],audit:['nueva'],_svReadRevision:8};
 const before=structuredClone(current);
 const summary=M.preview(current,'ordenesCompraIds','remove');
 assert.deepEqual(summary,{remaining:['keep','concurrent'],status:'recibida'});
 assert.ok(Object.isFrozen(summary)&&Object.isFrozen(summary.remaining));
 assert.deepEqual(current,before);
});
test('referencias ausentes, última referencia y datos malformados',()=>{
 assert.equal(M.preview(null,'ordenesCompraIds','remove'),undefined);
 assert.equal(M.preview({ordenesCompraIds:['keep']},'ordenesCompraIds','remove'),undefined);
 assert.equal(M.preview({ordenesCompraIds:['remove']},'ordenesCompraIds','remove').status,'preparacion');
 assert.deepEqual(M.preview(list,'ordenesIds','remove').remaining,['keep']);
 assert.throws(()=>M.preview({ordenesCompraIds:'mal'},'ordenesCompraIds','remove'),/revisión/);
});
test('ningún cliente anterior puede guardar por separado ni eliminar la OC',async()=>{
 const data=structuredClone({order,sale,list});
 let calls=0;
 const r={fbDB:{},fbRef:(_,p)=>p,fbRunTransaction:async()=>{calls++;},SVPurchaseCommercial:{execute:()=>{calls++;}}};
 for(const o of [order,{...order,ventaFbKey:null},{...order,listaMaterialesId:null},order])
  await assert.rejects(M.remove(r,o),{code:'SV_OC_JOINT_REQUIRED'});
 assert.equal(calls,0);
 assert.deepEqual({order,sale,list},data);
 assert.equal(require('../js/core/v4/operation-registry').get('ordenes.desvincular').writer,null);
});
for(const outcome of ['confirmed','denied','pending','cancelled'])test('pantalla de orden '+outcome,async()=>{
 const state={activeOrder:order},snapshot={baseline:1},calls=[];
 const context=vm.createContext({state,PATH_ORDERS:'sisventas/ordenes',commercialSnapshots:new Map([['sisventas/ordenes/remove',snapshot]]),
  document:{getElementById:()=>null,querySelectorAll:()=>[]},window:{svConfirm:async()=>outcome!=='cancelled',notify(){},
  SVPurchaseOrderLinks:{remove:()=>calls.push('obsolete')},SVPurchaseCommercial:{execute:async(kind,input,base)=>{
   calls.push([kind,input.orderKey,base]);
   if(outcome==='denied')throw Error('denied');
   return {committed:outcome==='confirmed'};
  }}}});
 require('./helpers/purchase-action-ui-fixture.cjs').install(context,source);
 const start=source.indexOf('  async function commercialRun(');
 vm.runInContext(source.slice(start,source.indexOf('\n  }\n',start)+5)+'\n'+source.slice(source.indexOf('  async function deleteActiveOrder('),source.indexOf('\n  var cancellationPort=')),context);
 await context.deleteActiveOrder();
 assert.deepEqual(calls,outcome==='cancelled'?[]:[['order-delete','remove',snapshot]]);
 assert.equal(state.activeOrder,outcome==='confirmed'?null:order);
});
