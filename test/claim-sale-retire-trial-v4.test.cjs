'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/claim-sale-creation-demo.cjs');
const {openTrial}=require('../cotizador/claim-sale-retire-trial-v4');
const {digest}=require('../cotizador/labor-guard');
const sale='sisventas/ventas/s',claim='sisventas/reclamos/r',active='sv_claim_sale_creation/v1/bySale/s';
const archive='sv_claim_sale_creation/v1/retired/create-demo-01';
async function setup(detach){
 const f=await fixture({sinId:detach}),{b,state,actor}=f;
 const rights=state.sv_permisos.admin.acciones;
 rights.soporte={eliminar:true};rights.ventas.eliminar=true;
 await f.open().create(f.command);
 const hooks={};
 let revision;
 const store={...b.store,saleDeleteFenceReady:true,saleDeleteActivityFenceReady:true,
  saleDeleteFinancialEvidence:require('../cotizador/sale-financial-dependencies-provider').create(),
  async query(path,field,value){
   a.match(path,/^sisventas\/.+/);a.ok(value!=null);
   return Object.fromEntries(Object.entries(b.get(path)||{}).filter(([,v])=>v?.[field]===value));
  },
  async acquire(lease){await b.store.acquire(lease);revision=digest(state);},
  async commitIfCurrent(patch,lease,id,validate){
   hooks.before?.();validate(b.get);
   if(revision!==digest(state))throw Error('revision');
   await b.store.commit(patch,lease,id);
   hooks.after?.();
  }
 };
 const auth={uid:'u',claims:{uid:'u',svAccessVersion:1}};
 const open=()=>openTrial({kind:'v4-fictional',store,current:()=>actor,authorize:async()=>structuredClone(auth)});
 const body={id:'remove-demo-01',reclamoKey:'r',expectedHash:digest(b.get(claim))};
 if(detach)Object.assign(body,{mode:'detach-sale',targetKey:'s',targetHash:digest(b.get(sale))});
 return {...f,openRetire:open,hooks,auth,input:{body,saleKey:'s',creationId:f.command.id}};
}
for(const detach of [true,false])test('F5 baja, pérdida de acuse y reapertura '+(detach?'venta':'reclamo'),async()=>{
 const f=await setup(detach),{input,b,hooks}=f;
 const event=b.get(active),origin='sv_labor_receipts/'+input.creationId,receipt=b.get(origin);
 const path='sv_labor_receipts/'+input.body.id;
 hooks.after=()=>{throw Error('acuse perdido');};
 await a.rejects(f.openRetire()(input),/acuse perdido/);
 delete hooks.after;
 a.equal(b.commits.length,2);
 const patch=b.commits[1],record=b.get(archive),saved=b.get(path);
 a.deepEqual(record.event,event);
 a.equal(record.originHash,digest(receipt));
 a.equal(record.fence,saved.fence);
 a.deepEqual(b.get(origin),receipt);
 for(const p of [sale,active]){a.equal(patch[p],null);a.equal(b.get(p),null);}
 a.deepEqual(patch[archive],record);
 a.deepEqual(patch[path],saved);
 a.equal(saved.result.retirementHash,digest(record));
 a.equal(patch.sv_labor_guard,null);
 a.equal(!!b.get(claim),detach);
 a.deepEqual(await f.openRetire()(input),saved.result);
 await a.rejects(f.openRetire()({...input,creationId:'create-demo-02'}));
 await a.rejects(f.openRetire()({...input,body:{...input.body,expectedHash:'0'.repeat(64)}}));
 a.equal(b.commits.length,2);
 if(detach){
  const next={...f.command,id:'create-demo-02',claimHash:digest(b.get(claim))};
  await f.open().create(next);
  a.ok(await f.verify());
  const state=digest(f.state);
  a.deepEqual(await f.openRetire()(input),saved.result);
  const body={...input.body,id:'remove-demo-02',expectedHash:digest(b.get(claim)),targetHash:digest(b.get(sale))};
  await a.rejects(f.openRetire()({...input,body}),{code:'SV_RETIRE_REVIEW'});
  a.equal(digest(f.state),state);
  await f.openRetire()({...input,body,creationId:next.id});
  a.deepEqual(b.get(archive),record);
  a.equal(b.get('sv_claim_sale_creation/v1/retired/'+next.id).removedBy,body.id);
  a.equal(b.commits.length,4);
 }
});
for(const [name,change] of Object.entries({
 origen:f=>f.state.sv_labor_receipts[f.command.id].actorUid='otro',
 vinculo:f=>f.state.sisventas.reclamos.r.ventaId='otra',
 archivo:f=>f.state.sv_claim_sale_creation.v1.retired={[f.command.id]:{}},
 permiso:f=>f.state.sv_permisos.admin.acciones.ventas.eliminar=false,
 sesion:f=>f.actor.session='otra',
 revision:f=>f.state.sisventas.sentinel.privado='cambio'
}))test('F5 deriva al confirmar '+name,async()=>{
 const f=await setup(true);
 let reached=false;
 f.hooks.before=()=>{reached=true;change(f);};
 await a.rejects(f.openRetire()(f.input));
 a.ok(reached);
 a.equal(f.b.commits.length,1);
 a.ok(f.b.get(active));a.ok(f.b.get(sale));
 a.equal(f.b.get('sv_labor_receipts/'+f.input.body.id),null);
});
test('F5 recuperación exige permiso y constancia íntegra',async()=>{
 const f=await setup(false);
 await f.openRetire()(f.input);
 f.state.sv_access_resets.u.required=true;
 await a.rejects(f.openRetire()(f.input));
 f.state.sv_access_resets.u.required=false;
 f.state.sv_claim_sale_creation.v1.retired[f.command.id].actorUid='otra';
 await a.rejects(f.openRetire()(f.input),{code:'SV_RETIRE_REVIEW'});
 a.equal(f.b.commits.length,2);
});
test('F5 dos solicitudes simultáneas comparten un único retiro',async()=>{
 const f=await setup(true),remove=f.openRetire();
 const answers=await Promise.allSettled([remove(f.input),remove(f.input)]);
 const saved=await f.openRetire()(f.input);
 a.ok(answers.some(x=>x.status==='fulfilled'));
 for(const reply of answers)if(reply.status==='fulfilled')a.deepEqual(reply.value,saved);
 a.equal(f.b.commits.length,2);
});
test('F5 origen contradictorio o cuenta ajena no inician baja',async()=>{
 const f=await setup(false);
 f.auth.uid='otra';
 await a.rejects(f.openRetire()(f.input));
 f.auth.uid='u';
 f.state.sv_claim_sale_creation.v1.bySale.s.creation.actorUid='otro';
 await a.rejects(f.openRetire()(f.input),{code:'SV_RETIRE_REVIEW'});
 a.equal(f.b.commits.length,1);
 a.ok(f.b.get(sale));a.equal(f.b.get(archive),null);
});
