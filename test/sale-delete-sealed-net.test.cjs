'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const {digest}=require('../cotizador/labor-guard');
const List=require('../cotizador/record-list-model');
const Financial=require('../cotizador/sale-financial-dependencies-model');
const {createSaleDeleteHttpAdapter,PATH}=require('../cotizador/sale-delete-http-adapter');
const stock='sisventas/inventario_operativo/p',order='sisventas/ordenes_trabajo/ot';
async function setup(general,steps=[3],withOther=false){
 const row={cod:'P',desc:'Producto',productoKey:'p',vendida:3,entregada:0,instalada:0,devuelta:0,devueltaPendiente:0,enTecnico:0,danada:0,faltante:0,custodiaActiva:false,custodiaClasificada:false};
 const ot={id:'OT-X',ventaFbKey:'s',tecnico:'Demo',estado:'en_curso',materiales:[row],audit:[]};
 const sale={id:'V-001',clienteFbKey:'c',responsableUid:'u',total:100,fecha:'2026-11-01'};
 const inventory={general,reservado:5,consumido:0,enCompra:7,_svReadRevision:1,asignaciones:{foreign:{reservado:5,consumido:0}}};
 const extra=withOther?{foreign:{...sale,id:'V-002',total:280}}:{};
 const pagos=withOther?{keep:{ventaFbKey:'foreign',monto:75,fecha:sale.fecha},own:{ventaFbKey:'s',monto:25,fecha:sale.fecha}}:{};
 const f=await createCoordinatedBackend({ventas:{s:sale,...extra},...(withOther?{pagos}:{}),ordenes_trabajo:{ot},inventario_operativo:{p:inventory},productos:{p:{codigo:'P',nombre:'Producto'}}});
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
for(const general of [0,2,5])test('real sealed receipt then explicit reversal / '+general,async()=>{
 const f=await setup(general);
 const result=await f.run();
 a.equal(result.statusCode,200);
 a.equal(f.get(order),null);
 const inv=f.get(stock);
 a.equal(inv.general,general);
 a.equal(inv.reservado,5);a.equal(inv.enCompra,7);
 a.deepEqual(inv.asignaciones,{foreign:{reservado:5,consumido:0}});
 a.equal(f.get('sisventas/compras_resumen/inventario_operativo/p').general,general);
 const after=f.get('sisventas'),writes=f.commits.length;
 await f.run();a.deepEqual(f.get('sisventas'),after);a.equal(f.commits.length,writes);
});
for(const change of ['new-stock','foreign','proof','adjustment','row','receipt','orphan','revision','movement']){
 test('sealed reversal requires intact evidence / '+change,async()=>{
  const f=await setup(change==='orphan'?5:2);
  const inv=f.state.sisventas.inventario_operativo.p,ot=f.state.sisventas.ordenes_trabajo.ot;
  if(change==='new-stock')inv.general+=11;
  if(change==='foreign')inv.asignaciones.foreign.reservado++;
  if(change==='proof')ot.deshacerEntrega.transfer++;
  if(change==='adjustment')inv.regularizacionesOT['delivery-test-0001'].r0.venta='foreign';
  if(change==='row')ot.materiales[0].entregadoPor='Otro';
  if(change==='receipt')ot.remitosEntrega['delivery-test-0001'].items[0].descripcion='Otro';
  if(change==='orphan')delete ot.deshacerEntrega;
  if(change==='revision')inv.stockFlowRevision=1;
  if(change==='movement')inv._svReadOperation='other';
  const before=f.get('sisventas'),writes=f.commits.length;
  await a.rejects(f.run(),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
  a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,writes);
 });
}
test('sealed reversal rechecks stock before committing and leaves a later receipt intact',async()=>{
 const f=await setup(2),read=f.store.read.bind(f.store),writes=f.commits.length;
 const expected=f.get('sisventas');
 let reads=0;
 f.store.read=async p=>{
  if(p===stock&&++reads===2){
   expected.inventario_operativo.p.general=13;
   f.state.sisventas.inventario_operativo.p.general=13;
  }
  return read(p);
 };
 await a.rejects(f.run(),e=>e.statusCode===409);
 a.ok(reads>=2);a.equal(f.commits.length,writes);a.deepEqual(f.get('sisventas'),expected);
});
test('ordinary deletion never assumes an unperformed delivery',async()=>{
 const f=await setup(2),before=f.get('sisventas'),writes=f.commits.length;
 delete f.body.undoUnperformedDelivery;
 await a.rejects(f.run(),{code:'SV_SALE_DELETE_OT_PHYSICAL'});
 a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,writes);
});
for(const steps of [[1,2],[1,'undo',3],[1,'undo',1,2]])for(const general of [0,2,5]){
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
 adjustment:i=>i.regularizacionesOT['delivery-test-0004'].r0.venta='foreign',
 undoId:(_,o)=>o.audit[1].remito.id='delivery-test-0004',
 undoQty:(_,o)=>o.audit[1].reintegro++,
 undoRow:(_,o)=>o.audit[1].remito.items[0]=null,
 actor:(_,o)=>o.audit[3].actorUid='foreign',
 stale:i=>i._svReadOperation='other'
})){
 test('partial reversal after undo rejects '+name+' without a business write',async()=>{
  const f=await setup(2,[1,'undo',1,2]);
  change(f.state.sisventas.inventario_operativo.p,f.state.sisventas.ordenes_trabajo.ot);
  const before=f.get('sisventas'),writes=f.commits.length;
  await a.rejects(f.run(),{code:'SV_SALE_DELETE_STOCK_REVIEW'});
  a.deepEqual(f.get('sisventas'),before);a.equal(f.commits.length,writes);
 });
}

const deliveryId='delivery-test-0001';
const altered={
 'hash ausente':({entry})=>{delete entry.undoHash;},
 'hash distinto':({entry})=>{entry.undoHash='f'.repeat(64);},
 'ajuste sin respaldo':({inv})=>{delete inv.regularizacionesOT;},
 'remito de otra venta':({ot})=>{ot.remitosEntrega[deliveryId].items[0].ventaFbKey='foreign';},
 'confirmación de otra venta':({entry})=>{entry.venta='foreign';},
 'ajuste y transferencia intercambiados':({proof})=>{proof.transfer=1;proof.adjustment=2;},
 'sello incompleto':({proof})=>{delete proof.receipt;},
 'sello de una entrega distinta':async({ot})=>{ot.deshacerEntrega=(await setup(0,[3],true)).get(order).deshacerEntrega;},
};
for(const [name,mutate] of Object.entries(altered))test('Árbol completo intacto ante '+name,async()=>{
 const f=await setup(2,[3],true),inv=f.state.sisventas.inventario_operativo.p,ot=f.state.sisventas.ordenes_trabajo.ot;
 const entry=inv.confirmacionesOT[deliveryId].r0;
 a.equal(entry.undoHash,digest(ot.deshacerEntrega));
 const pristine=digest(f.state);
 await mutate({entry,inv,ot,proof:ot.deshacerEntrega});
 a.notEqual(digest(f.state),pristine);
 const before=structuredClone(f.state),writes=f.commits.length;
 await a.rejects(f.run(),{statusCode:409,code:'SV_SALE_DELETE_STOCK_REVIEW'});
 a.equal(f.commits.length,writes);a.deepEqual(f.state,before);
});
test('Otra venta vigente con pago y asignación sobre el mismo SKU conserva su saldo y no recibe el reintegro',async()=>{
 const f=await setup(2,[3],true),before=structuredClone(f.state),writes=f.commits.length;
 const keep=['sisventas/ventas/foreign','sisventas/pagos/keep',stock+'/asignaciones/foreign'];
 const expected=keep.map(p=>f.get(p));a.ok(expected.every(Boolean));
 a.equal((await f.run()).statusCode,200);
 a.equal(f.get(stock).general,2);a.equal(f.get(stock).reservado,5);a.equal(f.get(stock).enCompra,7);
 a.equal(f.get('sisventas/compras_resumen/inventario_operativo/p').general,2);
 a.equal(f.get('sisventas/pagos/own'),null);a.equal(f.get('sisventas/ventas/s'),null);a.equal(f.get(order),null);
 a.deepEqual(keep.map(p=>f.get(p)),expected);
 const after=structuredClone(f.state);a.notDeepEqual(after,before);
 a.equal((await f.run()).statusCode,200);a.deepEqual(f.state,after);a.equal(f.commits.length,writes+1);
});
test('Solicitud dirigida a venta ajena con hash de la primera rechaza sin escritura',async()=>{
 const f=await setup(2,[3],true),before=structuredClone(f.state),writes=f.commits.length;
 f.body.ventaKey='foreign';
 a.notEqual(digest(f.get('sisventas/ventas/foreign')),f.body.expectedHash);
 await a.rejects(f.run(),{statusCode:409,code:'SV_SALE_DELETE_BLOCKED'});
 a.equal(f.commits.length,writes);a.deepEqual(f.state,before);
});
