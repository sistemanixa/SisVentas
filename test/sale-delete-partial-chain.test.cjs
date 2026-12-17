'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {digest}=require('../cotizador/labor-guard');
const List=require('../cotizador/record-list-model');
const Financial=require('../cotizador/sale-financial-dependencies-model');
const {createSaleDeleteHttpAdapter,PATH}=require('../cotizador/sale-delete-http-adapter');
const stock='sisventas/inventario_operativo/p',order='sisventas/ordenes_trabajo/ot';
async function setup(general,steps=[3]){
 const row={cod:'P',desc:'Producto',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false};
 const ot={id:'OT-X',ventaFbKey:'s',tecnico:'Demo',estado:'en_curso',materiales:[row],audit:[]};
 const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
 const inventory={general,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
 const f=await createCoordinatedBackend({ventas:{s:sale},ordenes_trabajo:{ot},inventario_operativo:{p:inventory},productos:{p:{codigo:'P',nombre:'Producto'}}});
 apply(f.state,{sv_operational_read_config:{schema:1,ready:true,generation:'fixture'},sv_record_list_config:{schema:1,ready:true},
  'sv_labor_config/otLifecycleVersion':1,'sv_labor_config/otDeliveryVersion':1,'sv_chat_roles/u':{rol:'admin',activo:true},
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{venta:true,ordentrabajo:true},acciones:{ventas:{eliminar:true},ot:{eliminar:true,entregarMateriales:true}}},
  [List.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:'a'.repeat(64)},ot:List.summary('ordenes_trabajo',ot)}});
 f.store.query=async(p,k,v)=>Object.fromEntries(Object.entries(f.get(p)||{}).filter(([,r])=>r[k]===v));
 f.store.verifyOTDeliveryFence=async()=>({schema:1,verified:true,canonicalOT:true,inventory:true,rulesDigest:'f'.repeat(64)});
 const now=()=>1792530000000;
 const api=require('../cotizador/ot-lifecycle').createOTLifecycle({db:{ref:p=>({get:async()=>({val:()=>f.get(p)})})},store:f.store,guard:f.guard,enabled:true,commercialPages:true,now});
 for(const [i,qty] of steps.entries()){
  const changes=qty==='undo'?{undoDelivery:'delivery-test-0001'}:{entregas:[{index:0,cantidad:qty}]};
  await api.execute({uid:'u',claims:{uid:'u'}},{id:'delivery-test-000'+(i+1),otKey:'ot',kind:'delivery',expectedOTHash:digest(f.get(order)),changes,action:'Entrega ficticia'});
 }
 if(steps.length===1)a.equal(f.get(order).deshacerEntrega.transfer,Math.min(3,general));
 a.equal(f.get(stock).general,Math.max(0,general-3));
 apply(f.state,(await Financial.prepare({ventas:f.get('sisventas/ventas'),gastos:{},ctaemp:{},comisiones_generacion:{},sv_commission_generation:{}},{generation:'sale-safety-real-provider'})).patch);
 f.store.saleDeleteFinancialEvidence=require('../cotizador/sale-financial-dependencies-provider').create();
 f.store.saleDeleteFenceReady=true;f.store.saleDeleteActivityFenceReady=true;
 const adapter=createSaleDeleteHttpAdapter({authorize:f.gateway.authorize,guard:f.guard,store:f.store,enabled:true,now});
 const body={id:'sale-delete-sealed-0001',ventaKey:'s',expectedHash:digest(f.get('sisventas/ventas/s')),undoUnperformedDelivery:true};
 return {...f,body,run:()=>adapter.handle({method:'POST',url:PATH,headers:{authorization:'Bearer fixture-token'}},body)};
}
for(const steps of [[1,2],[1,'undo',3],[1,'undo',1,2],[1,1,1],[1,'undo',1,1,1],[0.5,0.5,1,1]])for(const general of [0,2,5]){
 test('active receipts '+steps.join('/')+' general '+general,async()=>{
  const f=await setup(general,steps);
  const before=f.get(stock),writes=f.commits.length;
  a.equal((await f.run()).statusCode,200);
  const after=f.get(stock);
  a.equal(after.general,general);
  a.equal(after.reservado,5);
  a.equal(after.enCompra,7);
  a.deepEqual(after.asignaciones,{foreign:before.asignaciones.foreign});
  a.equal(f.get('sisventas/compras_resumen/inventario_operativo/p').general,general);
  a.equal(f.get(order),null);
  const saved=f.get('sisventas');
  await f.run();
  a.deepEqual(f.get('sisventas'),saved);
  a.equal(f.commits.length,writes+1);
 });
}
for(const [name,change] of Object.entries({
 seal:i=>delete i.confirmacionesOT['delivery-test-0003'].r0.undoHash,
 signature:i=>i.confirmacionesOT['delivery-test-0004'].r0.signature='f'.repeat(64),
 foreign:i=>{i.asignaciones.foreign.reservado++;i.reservado++;},
 later:i=>i.general+=11,
 adjustment:i=>i.regularizacionesOT['delivery-test-0005'].r0.venta='foreign',
 undoId:(_,o)=>o.audit[1].remito.id='delivery-test-0004',
 undoQty:(_,o)=>o.audit[1].reintegro++,
 undoRow:(_,o)=>o.audit[1].remito.items[0]=null,
 actor:(_,o)=>o.audit[3].actorUid='foreign',
 middleRevision:i=>i.confirmacionesOT['delivery-test-0004'].r0.revision=1,
 missingMiddle:i=>delete i.confirmacionesOT['delivery-test-0004'],
 shuffled:(_,o)=>o.audit.splice(3,2,o.audit[4],o.audit[3]),
 stale:i=>i._svReadOperation='other'
})){
 test('partial reversal after undo rejects '+name+' without a business write',async()=>{
  const f=await setup(2,[1,'undo',1,1,1]);
  change(f.state.sisventas.inventario_operativo.p,f.state.sisventas.ordenes_trabajo.ot);
  const before=f.get('sisventas'),writes=f.commits.length;
  await a.rejects(f.run(),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
  a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,writes);
 });
}
test('same aggregate shortage moved to a nonempty intermediate balance requires review',async()=>{
 const f=await setup(2,[1,1,1]),inv=f.state.sisventas.inventario_operativo.p;
 const middle='delivery-test-0002',last='delivery-test-0003';
 inv.confirmacionesOT[middle].r0.regularization=1;
 inv.confirmacionesOT[last].r0.regularization=0;
 inv.regularizacionesOT[middle]=structuredClone(inv.confirmacionesOT[middle]);
 delete inv.regularizacionesOT[last];
 const before=structuredClone(f.state.sisventas),writes=f.commits.length;
 await a.rejects(f.run(),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
 a.deepEqual(f.state.sisventas,before);
 a.equal(f.commits.length,writes);
});
