'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {apply}=require('./helpers/labor-ui-flow.cjs');
const F=require('../cotizador/sale-financial-dependencies-model');
const Lists=require('../cotizador/record-list-model');
const C=require('../cotizador/ot-checklist-model');
const {digest}=require('../cotizador/labor-guard');
const {createOTLifecycle}=require('../cotizador/ot-lifecycle');
const checkPath=C.path+'/ot',otPath='sisventas/ordenes_trabajo/ot',salePath='sisventas/ventas/s';
const claimPath='sisventas/reclamos/r';
async function fixture({conflicting=false}={}){
 const link={origen:'reclamo',reclamoKey:'r',reclamoFbKey:'r',reclamoId:'R-DEMO'};
 const claim={id:'R-DEMO',clienteFbKey:'c',estado:'ot_activa',ventaKey:'s',ventaFbKey:'s',ventaId:'V-DEMO',
  otKey:'ot',otId:'OT-DEMO',descripcion:'Visita',historial:[{texto:'Alta'}]};
 const ot={...link,reclamoFBKey:conflicting?'other':'r',ventaKey:'s',id:'OT-DEMO',ventaFbKey:'s',ventaId:'V-DEMO',clienteFbKey:'c',estado:'en_progreso',
  _svListRevision:3,progreso:0,checks:C.checks({}),materiales:[{desc:'Instalación',esManoDeObra:true,vendida:1}],audit:[{accion:'Inicio'}]};
 const sale={...link,id:'V-DEMO',clienteFbKey:'c',responsableUid:'u',estadoInst:'pendiente_inst',estadoPago:'pendiente_pago',totalPagado:0,
  fecha:'2026-11-04',total:100,subtotal:100,iva:0,conIva:false,items:[{cod:'S',qty:1,punit:100,sub:100,costoTotalCompra:30}]};
 const f=await createCoordinatedBackend({reclamos:{r:claim},ventas:{s:sale},pagos:{},ordenes_trabajo:{ot},comisiones:{other:{monto:7}}});
 const {ventas,gastos,ctaemp}=f.state.sisventas;
 apply(f.state,(await F.prepare({ventas,gastos,ctaemp,comisiones_generacion:{},sv_commission_generation:{}},{generation:'ot-fin'})).patch);
 let state=null;
 for(const phase of Object.keys(C.counts))state=C.plan(state,ot,{phase,index:null,value:true,uid:'u',id:'fixture-'+phase,at:Date.now()});
 apply(f.state,{[checkPath]:state,sv_operational_read_config:{schema:1,ready:true,generation:'op'},
  sv_record_list_config:{schema:1,ready:true,generation:'list'},'sv_labor_config/otLifecycleVersion':1,
  'sv_permisos/admin':{indiceVersion:2,indiceRevision:1,indiceModulos:{ordentrabajo:true},acciones:{ot:{editar:true}}},
  [Lists.index+'/ordenes_trabajo']:{_svCoverage:{schema:1,ready:true,baselineCount:1,sourceHash:digest({ot})},ot:Lists.summary('ordenes_trabajo',ot)}});
 const db={ref:p=>({get:async()=>({val:()=>f.get(p)})})};
 const api=createOTLifecycle({db,store:f.store,guard:f.guard,enabled:true,commercialPages:true});
 const body={id:'demo-ot-final-1',otKey:'ot',kind:'close',expectedOTHash:digest(ot),action:'Cierre de prueba',
  changes:{conformidadCliente:'con_observaciones',observacionesCierre:'Revisión local',nombreConformidad:''}};
 const execute=()=>api.execute({uid:'u',claims:{uid:'u'}},body);
 const change=()=>apply(f.state,{[checkPath]:C.plan(f.get(checkPath),ot,{phase:'instalacion',index:0,value:false,id:'demo-cambio',uid:'u',at:Date.now()})});
 a.ok(f.guard.clientHistory&&f.guard.saleFinancialDependencies&&f.guard.clientAccounts);
 return {f,execute,change,body};
}
test('C3: independent 14/14, lost response, reread sale and projections, replay once',async()=>{
 const {f,execute,body}=await fixture(),prior=structuredClone(f.state);
 const commit=f.store.commit;
 let sends=0;
 f.store.commit=async(...args)=>{
  sends++;
  await commit(...args);
  throw Error('Respuesta perdida');
 };
 await a.rejects(execute(),e=>e.message==='Respuesta perdida'&&e.svLaborAttempted!==false);
 const persisted=structuredClone(f.state);
 const result=await execute();
 a.equal(sends,1);a.equal(f.commits.length,1);
 a.deepEqual(f.state,persisted);
 a.equal(result.committed,true);
 a.equal(result.ot.estado,'con_observaciones');
 a.equal(result.ot.progreso,100);
 const sale=await f.store.readAsUser(salePath,{uid:'u'});
 a.equal(sale.estadoInst,'en_instalacion');
 a.equal(sale.estadoPago,'pendiente_pago');
 a.equal(sale.otId,undefined);
 a.equal(sale.reclamoKey,'r');
 a.equal(sale.audit.length,1);
 a.deepEqual(f.get(claimPath),prior.sisventas.reclamos.r);
 a.deepEqual(f.get('sisventas/pagos'),prior.sisventas.pagos);
 a.deepEqual(f.get('sisventas/comisiones'),prior.sisventas.comisiones);
 a.deepEqual(f.get('sv_labor_indexes/paymentRefs_v1'),prior.sv_labor_indexes.paymentRefs_v1);
 a.deepEqual(f.get('sv_client_history/v1/sources/reclamos/r'),prior.sv_client_history.v1.sources.reclamos.r);
 a.equal(f.get('sv_client_history/v1/sources/ordenes_trabajo/ot/row/status'),result.ot.estado);
 a.equal(f.get('sv_client_history/v1/sources/ventas/s/row/status'),sale.estadoInst);
 a.equal(f.get('sv_commercial_pages/v1/records/sales/s/installation'),sale.estadoInst);
 a.equal(f.get('sv_commercial_pages/v1/records/sales/s/balanceCents'),10000);
 a.equal(f.get(F.ROOT+'/sales/s/sourceHash'),F.sourceDigest(sale));
 a.deepEqual(f.get(F.ROOT+'/records/'+F.digest(salePath)),F.image(salePath,sale));
 a.equal(f.get('sv_labor_receipts/'+body.id).result.committed,true);
});
test('C3: contradictory OT claim keys cannot close a linked sale',async()=>{
 const {f,execute}=await fixture({conflicting:true}),before=structuredClone(f.state);
 await a.rejects(execute(),e=>e.statusCode===409&&/reclamo/i.test(e.message));
 a.equal(f.commits.length,0);a.deepEqual(f.state,before);
});
for(const mode of ['checklist','claim','sale'])test('C3: reject changed '+mode+' after planning',async()=>{
 const {f,execute,change}=await fixture(),read=f.store.read;
 let expected;
 f.store.read=async p=>{
  if(p==='sv_chat_roles/u'&&f.get('sv_labor_guard')&&f.reads.some(([,k])=>k===checkPath)&&!expected){
   if(mode==='checklist')change();
   else apply(f.state,mode==='claim'?{[claimPath+'/ventaFbKey']:'other'}:{[salePath+'/reclamoKey']:'other'});
   expected=structuredClone(f.state);delete expected.sv_labor_guard;
  }
  return read(p);
 };
 await a.rejects(execute(),e=>e.statusCode===409);
 a.ok(expected);a.equal(f.commits.length,0);a.deepEqual(f.state,expected);
});
for(const [reason,delta] of Object.entries({
 missing:{[claimPath]:null},
 visit:{[claimPath+'/otKey']:'ot2'},
 sale:{[claimPath+'/ventaKey']:'s2'},
 identity:{[claimPath+'/id']:'R-DEMO-2'},
 alias:{[salePath+'/reclamoFbKey']:'r2'}
}))test('C3: reject stale claim before close - '+reason,async()=>{
 const {f,execute}=await fixture();
 apply(f.state,delta);
 const before=structuredClone(f.state);
 await a.rejects(execute(),e=>e.statusCode===409&&e.code==='SV_OT_CLAIM_CONFLICT'&&e.svLaborAttempted===false);
 a.equal(f.commits.length,0);a.deepEqual(f.state,before);
});
test('C3: unreadable claim does not become a definitive local rejection',async()=>{
 const {f,execute}=await fixture(),read=f.store.read;
 f.store.read=async p=>{if(p===claimPath)throw Error('unavailable');return read(p);};
 await a.rejects(execute(),e=>e.message==='unavailable'&&e.svLaborAttempted!==false);
 a.equal(f.commits.length,0);
});
