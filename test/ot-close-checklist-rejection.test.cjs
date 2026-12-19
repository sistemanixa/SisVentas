'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/ot-lifecycle-fixture.cjs');
const Index=require('../cotizador/record-list-model'),Checks=require('../cotizador/ot-checklist-model');
const {digest}=require('../cotizador/labor-guard');
const path='sisventas/ordenes_trabajo/ot',points='sv_ot_checklists/ot';
function setup(){
 const f=fixture(),ot=f.get(path);
 Object.assign(ot,{id:'OT-241-DEMO',estado:'en_progreso',checks:Checks.checks({}),progreso:0,_svListRevision:3});
 delete ot.firmaClienteUrl;delete ot.firmada;
 f.set(path,ot);f.set('sisventas/listados_resumen/ordenes_trabajo/ot',Index.summary('ordenes_trabajo',ot));
 f.set('sisventas/pagos',null);
 f.set('sisventas/ventas/sale/estadoInst','pendiente_inst');
 f.set('sisventas/ventas/sale/estadoPago','pendiente_pago');
 f.set('sisventas/ventas/sale/pagado',0);
 const body=f.body('close',{conformidadCliente:'conforme',nombreConformidad:'Cliente ficticio',observacionesCierre:'Observación de prueba'});
 let state=null;
 for(const phase of Object.keys(Checks.counts))state=Checks.plan(state,ot,{phase,index:null,value:true,uid:f.identity.uid,id:'demo-phase-'+phase,at:Date.now()});
 return {f,body,state};
}
for(const kind of ['absent','incomplete','invalid'])test('pre-write close conflict '+kind,async()=>{
 const {f,body,state}=setup();
 if(kind==='incomplete')state.checks.verificacion[5]=false;
 if(kind==='invalid')delete state.audit[state.lastChange.id];
 if(kind!=='absent')f.set(points,state);
 const before=f.get('sisventas');
 let rejection;
 await a.rejects(f.api.execute(f.identity,body),e=>{
  rejection=e;
  return e.statusCode===409&&/checklist/.test(e.message);
 });
 a.equal(f.commits.length,0);
 a.deepEqual(f.get('sisventas'),before);
 a.equal(f.get('sv_labor_receipts/'+body.id),null);
 a.equal(rejection.svLaborAttempted,false);
 const mem=new Map(),uid=f.identity.uid;
 const recovery=require('../js/core/labor-write-recovery').create({currentUserUid:uid,fbAuth:{currentUser:{uid}},
  sessionStorage:{getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}});
 await a.rejects(recovery.execute({uid,id:body.id,digest:digest(body)},async()=>{throw rejection;},()=>{}),/checklist/);
 a.equal(recovery.state(),null);
 a.equal(mem.size,0);
});
test('separate 14/14 authoritative checks and observation without signature or photos',async()=>{
 const {f,body,state}=setup();f.set(points,state);
 const r=await f.api.execute(f.identity,body);
 a.equal(r.committed,true);a.equal(r.ot.progreso,100);a.equal(r.ot.estado,'completada');
 a.equal(r.ot.observacionesCierre,body.changes.observacionesCierre);
 a.equal(f.get('sisventas/ventas/sale/estadoInst'),'instalado');
 a.equal(f.get('sisventas/ventas/sale/estadoPago'),'pendiente_pago');
 a.equal(f.get('sisventas/pagos'),null);a.equal(f.commits.length,1);
});
test('lost ACK is still uncertain and recovered with same id',async()=>{
 const {f,body,state}=setup();f.set(points,state);f.failAfterCommit();
 await a.rejects(f.api.execute(f.identity,body),e=>e.svLaborAttempted!==false&&/Respuesta perdida/.test(e.message));
 a.equal((await f.api.execute(f.identity,body)).committed,true);
 a.equal(f.commits.length,1);
});
test('authoritative incomplete record wins even if embedded checklist is full',async()=>{
 const {f,body,state}=setup();
 f.set(path+'/checks',state.checks);
 body.expectedOTHash=digest(f.get(path));
 state.checks.preparacion[0]=false;f.set(points,state);
 await a.rejects(f.api.execute(f.identity,body),e=>e.statusCode===409&&e.svLaborAttempted===false&&/checklist/.test(e.message));
 a.equal(f.commits.length,0);
});
test('a 409 at the commit boundary does not prove a rejected close',async()=>{
 const {createLaborGuard}=require('../cotizador/labor-guard');
 const f=fixture('admin',{createLaborGuard(options){
  const commit=options.store.commit;
  options.store.commit=async(...args)=>{
   await commit(...args);
   throw Object.assign(Error('post-commit'),{statusCode:409});
  };
  return createLaborGuard(options);
 }});
 const body=f.body();
 await a.rejects(f.api.execute(f.identity,body),e=>e.statusCode===409&&e.svLaborAttempted!==false);
 a.equal(f.commits.length,1);
 a.equal((await f.api.execute(f.identity,body)).committed,true);
 a.equal(f.commits.length,1);
});
