'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const H=require('./helpers/purchase-split-local-fixture.cjs');
const Flow=require('./helpers/purchase-planned-flow.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const History=require('../cotizador/client-history-model');
const Policy=require('../cotizador/commercial-models/purchase-action-policy.v1');
const Graph=require('../cotizador/sale-delete-target-index');
const Accounts=require('../cotizador/client-account-projections');
const owner=()=>H.seller;
const customers={clients:{A:{nombre:'Ficticio A',dir:'Sede A'},B:{nombre:'Ficticio B',dir:'Sede B'}},structures:{},index:{}};
async function indexes(s){
 const records=Object.fromEntries(History.domains.map(d=>[d,s[d]||{}]));
 return {...(await History.prepare({records,customers,owner,generation:'history-demo'})).patch,
  ...(await F.prepare({ventas:s.ventas,gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'financial-demo'})).patch,
  ...(await Accounts.prepare({sales:s.ventas,payments:{},customers,owner,generation:'fixture-accounts'})).patch};
}
async function setup(configure){
 const src=H.getPurchaseSource(),legacy=H.recoveryFixture();
 src.ordenes=legacy.originals.ordenes;
 Object.assign(src.inventario_operativo,legacy.originals.inventario_operativo);
 for(const id of ['A','B'])src.ventas['sale'+id].clienteFbKey=id;
 src.clientes=customers.clients;configure?.(src);
 const seed=await Flow(src);
 H.setPaths(seed.state,{...await indexes(src),sv_client_history_config:{schema:1,ready:true,generation:'history-demo',writerSchema:1}});
 let state=structuredClone(seed.state),revision=0;
 const permissions={indiceVersion:2,indiceModulos:{ordenes:true,balancecompra:true,detalle:true}};
 const snapshot=()=>structuredClone(state);
 // Each isolated session plans on its own copy. Publish only after revision and role recheck.
 async function session(){
  const flow=await Flow(src);
  Object.keys(flow.state).forEach(k=>delete flow.state[k]);
  Object.assign(flow.state,snapshot());
  const expected=revision;
  return async(kind,input,operationId,options={})=>{
   const allow=()=>Policy.allowed({kind,input,permissions,role:'admin'});
   if(!allow())throw Error('denied');
   const result=await flow.commit(kind,input,{operationId});
   options.beforePublish?.();if(expected!==revision||!allow())throw Error('stale');
   state=structuredClone(flow.state);revision++;
   if(options.drop)throw Error('ack lost');
   return result;
  };
 }
 const recover=id=>{
  const r=state.sv_purchase_receipts?.[id];
  a.equal(r?.committed,true);a.equal(r.operationId,id);a.equal(r.actorUid,H.seller);
  a.ok(!state.sv_purchase_pending?.[id]);return structuredClone(r);
 };
 return {session,snapshot,recover,legacy,revision:()=>revision,permissions};
}
test('two sales and a historical order share the same indexed cut across stale split and journal recovery',async()=>{
 const {session,snapshot,recover,legacy,revision}=await setup(),before=snapshot();
 const first=await session(),old=await session();
 const input={listKey:'joint'};
 await a.rejects(first('joint-split',input,H.splitId,{drop:true}),/ack lost/);
 const split=snapshot();
 await a.rejects(old('joint-split',input,'rival_split_001'),/stale/);
 a.deepEqual(snapshot(),split);recover(H.splitId);
 const parent=split.sisventas.listas_materiales.joint;
 const child=listKey=>({listKey,sourceRevision:parent._svReadRevision,sourceOperation:parent._svReadOperation});
 const stale=await session();
 await (await session())('materialize-split',child('A'),'materialize_A01');
 await a.rejects(stale('materialize-split',child('B'),'rival_child_001'),/stale/);
 await (await session())('materialize-split',child('B'),'materialize_B01');
 const pre=snapshot(),s=pre.sisventas;
 a.deepEqual(s.ordenes,before.sisventas.ordenes);a.deepEqual(s.inventario_operativo,before.sisventas.inventario_operativo);
 for(const id of ['A','B']){
  const list=s.listas_materiales[id];
  a.equal(list.ventaFbKey,'sale'+id);a.equal(list.compraConjuntaId,undefined);
  a.equal(s.ventas[list.ventaFbKey].clienteFbKey,id);
 }
 const key=legacy.orderKey,body={target:'order',key,expectedHash:F.sourceDigest(s.ordenes[key])};
 const peer=await session();
 await a.rejects((await session())('recover-journal',body,H.recoveryId,{drop:true}),/ack lost/);
 const done=snapshot(),after=F.normalizeRtdb(done.sisventas);
 await a.rejects(peer('recover-journal',body,'rival_recover_01'),/stale/);
 recover(H.recoveryId);recover(H.splitId);
 a.equal(revision(),4);a.deepEqual(snapshot(),done);
 a.equal(after.ordenes[key].recepciones.length,1);a.equal(after.ordenes[key].recepciones[0].id,legacy.receiptId);
 a.deepEqual(after.inventario_operativo.productA,s.inventario_operativo.productA);
 a.equal(after.inventario_operativo.productB.general,s.inventario_operativo.productB.general+1);
 a.equal(after.inventario_operativo.productB.enCompra,s.inventario_operativo.productB.enCompra-1);
 a.deepEqual(after.ventas,before.sisventas.ventas);
 for(const k of ['sv_client_history','sv_sale_financial_dependencies','sv_client_accounts']){
  a.ok(done[k]);a.deepEqual(done[k],before[k]);
 }
 const Op=require('../cotizador/operational-read-model');
 for(const sku of ['product','productA','productB'])
  a.deepEqual(after.compras_resumen.inventario_operativo[sku],F.normalizeRtdb(Op.summary('inventario_operativo',after.inventario_operativo[sku])));
 const get=p=>p.split('/').reduce((v,k)=>v?.[k],done);
 for(const [p,v]of Object.entries(await indexes(after)))a.deepEqual(F.normalizeRtdb(get(p)),F.normalizeRtdb(v),p);
 for(const p of [H.ORDER+key,H.LIST+'A',H.LIST+'B',H.LIST+'joint'])
  Graph.validateRecord(p,F.normalizeRtdb(get(p)),get(Graph.recordPath(p)));
});


function joint(src){
 const key='plan_list_supplier',stamp=Date.now()-100;
 const planned={fbKey:key,estado:'borrador',numero:'OC-F',generacionPendiente:true,listaMaterialesId:'joint',
  origen:'venta',ventaFbKey:'saleA',listaOrigenId:'A',items:[{productoKey:'product',cantidadOrdenada:2}]};
 src.ordenes[key]={...planned,generacionPendiente:false};
 src.listas_materiales.joint={origen:'conjunta',estado:'ordenada',ordenesIds:[key],
  compraConfirmacion:{fecha:stamp,estado:'pendiente',ordenes:[planned]},
  sources:['A','B'].map(id=>({listId:id,ventaFbKey:'sale'+id})),
  simuladorParaguay:{rows:[{sourceListId:'B',productKey:'product',existing:1}]}};
 for(const id of ['A','B']){
  const status=id==='A'?{estado:'ordenada',ordenesIds:[key]}:{estado:'stock_reservado'};
  Object.assign(src.listas_materiales[id],id==='B'?{estado:'cerrada'}:status);
  Object.assign(src.ventas['sale'+id],{compraEstado:status.estado},id==='A'?{ordenesCompraIds:[key]}:{});
 }
 Object.assign(src.inventario_operativo.product,{enCompra:2,operaciones:{compra_plan_list_supplier:stamp+1,existente_plan_joint_B:stamp+2}});
}
for(const missing of [false,true])test('joint list journal and stock marker missing='+missing,async()=>{
 const {session,snapshot,recover,revision}=await setup(src=>{
  joint(src);if(missing)delete src.inventario_operativo.product.operaciones.existente_plan_joint_B;
 });
 const before=snapshot(),s=before.sisventas;
 const body={target:'list',key:'joint',expectedHash:F.sourceDigest(s.listas_materiales.joint)};
 const run=await session(),peer=await session();
 if(missing){
  await a.rejects(run('recover-journal',body,'joint_missing01'),{statusCode:409});
  a.deepEqual(snapshot(),before);return;
 }
 await a.rejects(run('recover-journal',body,'joint_final01',{drop:true}),/ack lost/);
 recover('joint_final01');
 await a.rejects(peer('recover-journal',body,'joint_compete01'),/stale/);
 const after=snapshot();
 a.equal(revision(),1);a.equal(after.sisventas.listas_materiales.joint.compraConfirmacion.estado,'completa');
 for(const k of ['ordenes','ventas','inventario_operativo'])a.deepEqual(after.sisventas[k],s[k]);
 for(const k of ['sv_client_history','sv_sale_financial_dependencies','sv_client_accounts'])a.deepEqual(after[k],before[k]);
});
test('revocation after planning blocks publication',async()=>{
 const {session,snapshot,revision,permissions}=await setup(),before=snapshot();
 await a.rejects((await session())('joint-split',{listKey:'joint'},H.splitId,{beforePublish(){permissions.indiceModulos.detalle=false;}}),/stale/);
 a.equal(revision(),0);a.deepEqual(snapshot(),before);
});
test('lost ack before projection resumes only the projection on a reopened flow',async()=>{
 const {snapshot,legacy}=await setup(),initial=snapshot();
 const flow=await Flow(initial.sisventas);
 Object.assign(flow.state,initial);
 const key=legacy.orderKey,op=H.recoveryId;
 const body={target:'order',key,expectedHash:F.sourceDigest(flow.get(H.ORDER+key))};
 await a.rejects(flow.commit('recover-journal',body,{operationId:op,loseAckBeforeProjection:true}),/lost before projection/);
 const committed=flow.get('sv_purchase_receipts/'+op),stock=flow.get(H.INV+'productB'),order=flow.get(H.ORDER+key);
 a.ok(flow.get('sv_purchase_pending/'+op));a.equal(flow.commits.length,1);
 const reopened=await Flow(snapshot().sisventas);
 Object.assign(reopened.state,structuredClone(flow.state));
 await reopened.project(op);
 a.equal(reopened.get('sv_purchase_pending/'+op),null);
 a.deepEqual(reopened.get('sv_purchase_receipts/'+op),committed);
 a.deepEqual(reopened.get(H.INV+'productB'),stock);a.deepEqual(reopened.get(H.ORDER+key),order);
 a.equal(reopened.commits.length,0);
 for(const k of ['sv_client_history','sv_sale_financial_dependencies','sv_client_accounts'])a.deepEqual(reopened.state[k],snapshot()[k]);
});
