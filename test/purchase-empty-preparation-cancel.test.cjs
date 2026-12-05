'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Model=require('../cotizador/purchase-preparation-cancel-plan'),Input=require('../cotizador/purchase-preparation-cancel-input'),Graph=require('../cotizador/sale-delete-target-index');
function fixture(mode='omitted'){
 const sale={id:'V-FICTICIA',listaMaterialesId:'L',clienteFbKey:'client',responsableUid:'owner',subtotal:100,total:121,iva:21,pagos:{old:{monto:25}},comisionesGeneradas:{old:7},audit:{old:{accion:'Original'}}};
 const list={estado:'preparacion',origen:'venta',ventaFbKey:'S',simuladorParaguay:{version:6,complete:true,parameters:{usd:1000}},audit:[{accion:'Preparación original'}]};
 if(mode==='array'){list.items=[];sale.items=[];}
 if(mode==='populated'||mode==='excluded'){
  sale.items=[{cod:'P',productoKey:'P',qty:2,punit:50,sub:100,costoUnitarioCompra:12,costoTotalCompra:24,costoUnitarioAntesPreparacion:10,nota:'Histórico'}];sale.costoTotal=24;sale.margenPct=76;
  list.items=[{codigo:'P',productoKey:'P',linea:0,cantidadNecesaria:2,usarExistente:0,incluir:false,origenVentaItem:structuredClone(sale.items[0])}];
  list.simuladorParaguay.rows=[{code:'P',productKey:'P',sourceLine:0,purchaseExcluded:true,method:'exterior',agreed:99,qty:0,existing:0}];
 }
 if(mode==='populated'){delete list.items;delete list.simuladorParaguay.rows;}
 return{listKey:'L',list,sales:{S:sale},children:{},products:{},providers:{},inventory:{},context:{operationId:'cancel_empty_fixture',ordersComplete:true,orders:{},graphCoverageRevision:7,tipoCambioConfig:{}},actor:'admin_fixture',stamp:1796460000000};
}
for(const mode of ['omitted','array','excluded','populated'])test('cancels '+mode+' without inventing costs or changing sale identity and history',()=>{
 const f=fixture(mode),before=structuredClone(f),plan=Model.plan(f),sale=plan.records.find(r=>r.path==='sisventas/ventas/S').after,list=plan.records.find(r=>r.path==='sisventas/listas_materiales/L').after;
 a.deepEqual(f,before);a.equal(plan.records.length,2);a.ok(plan.records.every(r=>/^sisventas\/(ventas|listas_materiales)\//.test(r.path)));
 for(const field of Object.keys(before.sales.S).filter(k=>k!=='audit'))a.deepEqual(sale[field],before.sales.S[field],field);
 a.equal(Object.hasOwn(sale,'items'),Object.hasOwn(before.sales.S,'items'));a.equal(Object.hasOwn(sale,'costoTotal'),Object.hasOwn(before.sales.S,'costoTotal'));a.equal(Object.hasOwn(sale,'margenPct'),Object.hasOwn(before.sales.S,'margenPct'));
 a.deepEqual(sale.audit.old,before.sales.S.audit.old);a.equal(Object.keys(sale.audit).length,2);a.equal(list.estado,'cancelada');a.equal(list.cancelacionExteriorAplicada,f.context.operationId);a.equal(list.ventaFbKey,'S');a.equal(sale.listaMaterialesId,'L');a.equal(list.simuladorParaguay,undefined);a.deepEqual(list.preparacionExteriorEliminada.simulador,before.list.simuladorParaguay);a.deepEqual(list.audit[0],before.list.audit[0]);
 const replay=Model.plan({...f,list,sales:{S:sale}});a.equal(replay.alreadyCancelled,true);a.deepEqual(replay.records,[]);
});
for(const [name,mutate]of [
 ['null material rows',f=>f.list.items=null],['object material rows',f=>f.list.items={}],['null sale rows',f=>f.sales.S.items=null],
 ['unknown cost without rows',f=>f.sales.S.costoTotal=50],['already applied list',f=>f.list.aplicacionExteriorId='old'],
 ['already applied simulator',f=>f.list.simuladorParaguay.exteriorAppliedAt=123],['sale application marker',f=>f.sales.S.aplicacionExteriorId='old'],
 ['receipt references',f=>f.sales.S.recepcionesAplicadas={old:1}],['order references',f=>f.sales.S.ordenesCompraIds=['O']],
 ['existing orders',f=>f.context.orders.O={listaMaterialesId:'L'}],['reserved list',f=>f.list.stockExistenteReservado=true],
 ['active simulator product',f=>f.list.simuladorParaguay.rows=[{code:'P',qty:1,method:'exterior'}]],
 ['stock simulator without a material',f=>f.list.simuladorParaguay.rows=[{code:'P',sourceLine:0,qty:0,needed:1,existing:1,method:'stock'}]]
])test('empty preparation with '+name+' stays review without mutation',()=>{const f=fixture();mutate(f);const before=structuredClone(f);a.throws(()=>Model.plan(f),{code:'SV_PURCHASE_PREPARATION_CANCEL'});a.deepEqual(f,before);});
for(const [name,mutate]of [
 ['stock choice',f=>f.list.items[0].usarExistente=1],['received quantity',f=>f.sales.S.items[0].cantidadCompraReal=1],
 ['actual receipt cost',f=>f.sales.S.items[0].costoRealCompraAcumulado=1],['unknown historical cost',f=>f.sales.S.items[0].comisionCostoHistoricoPendiente=true],
 ['applied item marker',f=>f.sales.S.items[0].compraExteriorAplicada={origen:'preparacion'}]
])test('excluded material with '+name+' stays review',()=>{const f=fixture('excluded'),before=structuredClone(f);mutate(f);const changed=structuredClone(f);a.throws(()=>Model.plan(f),{code:'SV_PURCHASE_PREPARATION_CANCEL'});a.deepEqual(f,changed);a.notDeepEqual(f,before);});
test('input skips supplier lookup for excluded rows and performs only explicit linked reads',async()=>{
 const f=fixture('excluded'),reads=[],coverage={schema:2,ready:true,generation:'empty-fixture',revision:7,records:1,sourceAccumulator:'0'.repeat(64)};
 const plan=await Input.plan({...f,operationId:f.context.operationId,read:async p=>{reads.push(p);if(p==='sisventas/ventas/S')return structuredClone(f.sales.S);if(p===Graph.ROOT+'/coverage')return coverage;return null;},query:async()=>({})});
 a.equal(plan.records.length,2);a.equal(reads.some(p=>p.startsWith('sisventas/productos/')||p.startsWith('sisventas/proveedores/')||p.startsWith('sisventas/inventario_operativo/')),false);
});
test('empty source crosses canonical approval and projection with same-ID ACK recovery and zero physical effects',async()=>{
 const f=fixture('populated'),flow=await require('./helpers/purchase-planned-flow.cjs')({ventas:f.sales,listas_materiales:{L:f.list},inventario_operativo:{untouched:{general:7,reservado:0,enCompra:0}}});
 const F=require('../cotizador/sale-financial-dependencies-model'),before=flow.get('sisventas'),body={listKey:'L',expectedHash:F.sourceDigest(flow.get('sisventas/listas_materiales/L'))},operationId='empty_cancel_pipeline_001';
 await a.rejects(()=>flow.commit('cancel-preparation',body,{operationId,loseAckBeforeProjection:true}),/acknowledgement lost/);
 a.equal(flow.get('sv_purchase_pending/'+operationId),true);const committed=flow.get('sisventas');
 await flow.commit('cancel-preparation',body,{operationId});await flow.commit('cancel-preparation',body,{operationId});
 a.equal(flow.get('sv_purchase_pending/'+operationId),null);a.equal(flow.commits.length,1);a.deepEqual(flow.get('sisventas'),committed);a.deepEqual(flow.get('sisventas/inventario_operativo'),before.inventario_operativo);
 const sale=flow.get('sisventas/ventas/S');for(const field of Object.keys(before.ventas.S).filter(k=>k!=='audit'))a.deepEqual(sale[field],before.ventas.S[field]);a.equal(sale.costoTotal,24);a.deepEqual(sale.items,before.ventas.S.items);a.equal(flow.get('sisventas/listas_materiales/L/estado'),'cancelada');
});
