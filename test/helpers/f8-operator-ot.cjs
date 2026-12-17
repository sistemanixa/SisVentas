'use strict';
const a=require('node:assert/strict');
const Command=require('./f8-ot-commands.cjs');
const {apply}=require('./labor-ui-flow.cjs');

async function finishReceivedSale(b,saleKey='s'){
 const k={sale:saleKey};
 const before=b.get('sisventas');
 const sale=before.ventas[saleKey],item=sale.items[0];
 a.equal(item.productoKey,undefined);
 a.deepEqual([item.pid,item.productoFbKey],['p0','p0']);
 b.actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
 Object.assign(b.state.sv_labor_config,{otLifecycleVersion:1,otDeliveryVersion:1});
 b.state.sisventas.config.stockFlow={schema:1,ready:true,cutId:'f8-clean-ot'};
 k.ot=await Command.create(b,k);
 const path='sisventas/ordenes_trabajo/'+k.ot;
 const read=()=>({...b.get(path),fbKey:k.ot});
 const ot=read(),row=ot.materiales[0];
 a.equal(row.productoKey,'p0');
 for(const field of Object.keys(item))a.deepEqual(row[field],item[field],field);
 const actor={uid:b.actor.uid,role:b.get('sv_chat_roles/u/rol'),name:'Titular ficticio',permissionRevision:b.get('sv_permisos/admin/indiceRevision'),accessVersion:null};
 const writes=[];
 const adapter=require('../../js/core/stock-clean-ot-adapter.v1').create({
  capture:()=>actor,current:x=>x===actor,operationId:()=>crypto.randomUUID(),isService:require('../../cotizador/ot-lifecycle-model').service,
  readFresh:async p=>b.get(p),update:async patch=>{writes.push(patch);apply(b.state,patch);}
 });
 const bridge=require('../../js/core/stock-clean-ot-lifecycle-bridge.v1').create({adapter,readConfirmed:async key=>b.get('sisventas/ordenes_trabajo/'+key)});
 const prepared=await bridge.prepare(ot,{kind:'delivery'});
 const deliver=()=>bridge.save(ot,{entregas:[{index:0,qty:2}]},{kind:'delivery',prepared});
 a.equal((await deliver()).confirmed,true);
 const delivered=b.get('sisventas');
 await a.rejects(deliver(),{code:'SV_STOCK_OT_REVIEW'});
 a.deepEqual(b.get('sisventas'),delivered);a.equal(writes.length,1);
 for(const tree of [delivered,delivered.compras_resumen]){
  const sku=tree.inventario_operativo.p0;
  a.deepEqual([sku.general,sku.enCompra,sku.stockFlowRevision],[0,0,2]);
  a.equal(Object.hasOwn(sku,'reservado'),false);
 }
 const draft=read();
 a.equal(Object.keys(draft.remitosEntrega).length,1);
 const remito=Object.values(draft.remitosEntrega)[0];
 a.deepEqual([remito.items[0].ventaFbKey,remito.items[0].cantidad],[saleKey,2]);
 a.equal(remito.ajustesStock,undefined);
 Object.assign(draft.materiales[0],{instalada:2,custodiaClasificada:true});draft.custodiaRendida=true;
 a.equal((await bridge.save(read(),draft,{kind:'custody'})).confirmed,true);
 a.equal(writes.length,2);
 b.lifecycle=require('../../cotizador/ot-lifecycle').createOTLifecycle({
  db:{ref:p=>({get:async()=>({val:()=>b.get(p)})})},store:b.store,guard:b.guard,enabled:true,commercialPages:true
 });
 const result=await Command.finish(b,k);
 const persisted=JSON.parse(JSON.stringify(b.get('sisventas')));
 const reloaded=persisted.ordenes_trabajo[k.ot];
 a.equal(reloaded.estado,'completada');
 a.deepEqual([reloaded.materiales[0].entregada,reloaded.materiales[0].instalada,reloaded.custodiaRendida],[2,2,true]);
 a.deepEqual(reloaded.remitosEntrega,delivered.ordenes_trabajo[k.ot].remitosEntrega);
 a.deepEqual([result.sale.estadoInst,result.sale.total,result.sale.totalPagado,result.sale.costoTotal],['instalado',242,242,44]);
 a.deepEqual(result.sale.items,sale.items);
 for(const domain of ['inventario_operativo','compras_resumen'])a.deepEqual(b.get('sisventas/'+domain),delivered[domain],domain);
 for(const domain of ['pagos','cobros_grupos','presupuestos','gastos','comisiones','comisiones_generacion','ctaemp','ordenes'])
  a.deepEqual(b.get('sisventas')[domain],before[domain],domain);
 await require('./f8-operator-cleanup.cjs').checkBlockedRemoval(b,saleKey);
 return delivered.ordenes_trabajo[k.ot];
}
module.exports={finishReceivedSale};
