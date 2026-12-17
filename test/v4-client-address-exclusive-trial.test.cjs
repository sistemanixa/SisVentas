'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {open}=require('./helpers/client-address-exclusive-trial.cjs');
const List=require('../cotizador/record-list-model'),Fields=require('../cotizador/ot-fields-model');
const {digest}=require('../cotizador/labor-guard');
const {fixture,input,caller}=require('./helpers/client-address-data.cjs');
test('una identidad y una operación para ficha, sede y dos OT',async()=>{
 const {start,store,orders,image}=await fixture(),api=start(),t=api.prepare(input);
 a.deepEqual(t.scope.orders,['o','other']);
 const {record}=await api.confirm(t);
 a.equal(record.uid,'u');
 const raw=store.image.sisventas;
 a.deepEqual(raw.clientes.c,{...image.sisventas.clientes.c,dir:'Nueva',direccion:'Nueva'});
 a.equal(raw.clientes_unificados.g.sedes.sede_c.direccion,'Nueva');
 for(const key of t.scope.orders){
  const event=store.image.sv_ot_fields_audit[key][t.id],row=raw.ordenes_trabajo[key];
  a.equal(event.uid,'u');a.equal(event.id,t.id);a.equal(event.at,record.at);
  a.equal(row.dir,'Nueva');a.equal(row.direccion,'Nueva');a.equal(row._svOTFieldsOperation,t.id);
  a.deepEqual(Fields.sourceOT(row),Fields.sourceOT(orders[key]));
  a.equal(raw.listados_resumen.ordenes_trabajo[key].dir,'Nueva');
 }
 for(const k of ['closed','custom','foreign'])a.deepEqual(raw.ordenes_trabajo[k],orders[k]);
});
for(const [name,reason,mutate] of [
 ['revisión de permisos','authority',x=>x.sv_permisos.admin.indiceRevision++],
 ['edición OT','permission',x=>x.sv_permisos.admin.acciones.ot.editarDatosAdministrativos=false],
 ['edición cliente','permission',x=>x.sv_permisos.admin.acciones.clientes.editar=false],
 ['módulo OT','module',x=>x.sv_permisos.admin.indiceModulos.ordentrabajo=false],
 ['usuario desactivado','session',x=>x.sv_chat_roles.u.activo=false],
 ['sesión reemplazada','authority',(_,s)=>s.sessionId='otra'],
 ['identidad distinta','session',(_,s)=>s.authUid='otro'],
 ['revisión OT','stale',x=>x.sisventas.ordenes_trabajo.other._svListRevision++],
 ['revisión ficha','stale',x=>x.sisventas.clientes.c.activoRevision++],
 ['sede','stale',x=>x.sisventas.clientes_unificados.g.sedes.sede_c.direccion='Otra'],
 ['alta de OT','stale',x=>x.sisventas.ordenes_trabajo.nueva={clienteFbKey:'c'}]
])test('aborta sin efecto parcial al cambiar '+name,async()=>{
 const {start,store,session}=await fixture();
 let expected;
 const api=start(stage=>{
  a.equal(stage,'prepared');
  mutate(store.image,session);
  expected=structuredClone(store.image);
 });
 await a.rejects(api.confirm(api.prepare(input)),{reason});
 a.deepEqual(store.image,expected);
});
test('acuse perdido, consulta y reintento sin doble efecto',async()=>{
 const {start,store}=await fixture();
 const api=start(stage=>{if(stage==='committed')throw Error('sin acuse');}),t=api.prepare(input);
 await a.rejects(api.confirm(t),/sin acuse/);
 const after=structuredClone(store.image),result=start().resolve(t);
 a.equal(result.status,'committed');
 a.deepEqual(await start().confirm(t),result);
 a.deepEqual(store.image,after);
 store.image.sv_ot_fields_audit.o[t.id].uid='otro';
 a.throws(()=>start().resolve(t),{reason:'event'});
});
test('dos propuestas concurrentes, sólo una publicación',async()=>{
 const {start,store}=await fixture(),api=start(),first=api.prepare(input),second=api.prepare({...input,address:'Otra'});
 const loser=start(async stage=>{if(stage==='prepared')await api.confirm(second);});
 await a.rejects(loser.confirm(first),{reason:'stale'});
 a.deepEqual(Object.keys(store.image.sv_labor_receipts),[second.id]);
 a.equal(store.image.sisventas.clientes.c.dir,'Otra');
});
test('doble confirmación simultánea reutiliza comprobante',async()=>{
 const {start,store}=await fixture(),api=start(),t=api.prepare(input);
 const [one,two]=await Promise.all([api.confirm(t),start().confirm(t)]);
 a.deepEqual(one,two);a.equal(store.image.sisventas.ordenes_trabajo.o._svListRevision,8);
});
test('sin coordinación o cobertura y sin aceptar identidad o alcance del solicitante',async()=>{
 const {start,store,image}=await fixture(),api=start();
 a.throws(()=>open({kind:'otro',store}),{reason:'lab'});
 a.throws(()=>api.prepare({...input,uid:'otro'}),{reason:'input'});
 const t=api.prepare(input);
 t.scope.orders.pop();
 await a.rejects(api.confirm(t),{reason:'ticket'});
 image.sv_client_history_config.ready=false;
 await a.rejects(api.confirm(api.prepare(input)),{reason:'coordinator'});
 delete image.sisventas.listados_resumen.ordenes_trabajo.o;
 a.throws(()=>api.prepare(input),{reason:'coverage'});
 a.equal(store.image.sv_labor_receipts,undefined);
});
test('segunda edición conserva procedencia y ambos comprobantes',async()=>{
 const {start,store,orders}=await fixture(),api=start(),first=api.prepare(input);
 const original=await api.confirm(first);
 const second=api.prepare({...input,address:'Tercera'});
 await api.confirm(second);
 a.deepEqual(start().resolve(first),original);
 const row=store.image.sisventas.ordenes_trabajo.o;
 a.equal(row.dir,'Tercera');a.equal(row._svListRevision,9);
 a.deepEqual(Fields.sourceOT(row),Fields.sourceOT(orders.o));
 a.deepEqual(Object.keys(store.image.sv_ot_fields_audit.o),[first.id,second.id]);
});

test('ficha con dos OT comparte un solo comprobante y respeta las exclusiones',async()=>{
 const f=await caller();
 const [r,s]=await Promise.all([f.save(),f.save()]);
 a.equal(r.cantidadOT,2);a.deepEqual(s,r);
 const {sisventas:raw,sv_ot_fields_audit:events}=f.store.image;
 const [id]=f.store.reviews.keys();a.equal(f.store.reviews.size,1);
 a.equal(raw.clientes.c.dir,'Nueva');a.equal(raw.clientes_unificados.g.sedes.sede_c.direccion,'Nueva');
 for(const k of ['o','other']){
  a.equal(raw.ordenes_trabajo[k].dir,'Nueva');a.equal(raw.listados_resumen.ordenes_trabajo[k].dir,'Nueva');
  a.deepEqual(Object.keys(events[k]),[id]);a.equal(events[k][id].uid,'u');
 }
 for(const k of ['custom','foreign','closed'])a.deepEqual(raw.ordenes_trabajo[k],f.orders[k]);
});
test('acuse perdido se verifica sin volver a confirmar',async()=>{
 let commits=0;
 const f=await caller(stage=>{if(stage==='committed'){commits++;throw Error('Sin acuse');}});
 await a.rejects(f.save(),/Sin acuse/);
 a.equal((await f.save()).cantidadOT,2);a.equal(commits,1);a.equal(f.store.reviews.size,1);
});
for(const [name,change] of Object.entries({
 base:f=>f.host.fbDB={},sesion:f=>f.host.fbAuth.currentUser={uid:'u'},rol:f=>f.host.currentRole='lector',
 revision:f=>f.host.PERMISOS_ROLES.admin.indiceRevision++,permiso:f=>f.host.permisoModulo=()=>false,
 concurrente:f=>f.store.image.sisventas.ordenes_trabajo.o.notas='Otro'
}))test('ficha interrumpida antes de publicar por '+name,async()=>{
 const f=await caller(stage=>{if(stage==='prepared')change(f);});
 await a.rejects(f.save(),e=>['SV_V4_CLIENT_ADDRESS_CONFLICT','SV_CLIENT_ADDRESS_TRIAL'].includes(e.code));
 a.equal(f.store.image.sisventas.clientes.c.dir,'Uno');a.equal(f.store.image.sisventas.ordenes_trabajo.other.dir,'Uno');
 a.equal(f.store.image.sv_client_address_trial,undefined);
});
test('sin pérdida silenciosa de campos ni cobertura incompleta',async()=>{
 const f=await caller();
 await a.rejects(f.save({tel:'222'}),{code:'SV_V4_CLIENT_ADDRESS_CONFLICT'});
 f.box.otData=f.box.otData.filter(o=>o.fbKey!=='other');
 await a.rejects(f.save(),{reason:'scope'});a.equal(f.store.reviews.size,0);
});

test('una lista local vacía no deja guardar sólo la ficha si hay OT abiertas',async()=>{
 const f=await caller();f.box.otData=[];
 await a.rejects(f.save(),{reason:'scope'});
 a.equal(f.store.reviews.size,0);a.equal(f.store.image.sisventas.clientes.c.dir,'Uno');
});
test('sin OT vinculadas se guarda el domicilio sin inventar eventos',async()=>{
 const f=await caller(),raw=f.store.image.sisventas;
 for(const k of ['o','other']){
  raw.ordenes_trabajo[k].estado='completada';
  raw.listados_resumen.ordenes_trabajo[k]=List.summary('ordenes_trabajo',raw.ordenes_trabajo[k]);
 }
 f.box.otData=[];
 a.equal((await f.save()).cantidadOT,0);
 a.equal(f.store.image.sisventas.clientes.c.dir,'Nueva');
 a.equal(f.store.image.sv_ot_fields_audit,undefined);
});

test('dos formularios con la misma base no publican dos confirmaciones',async()=>{
 const f=await caller(),copy=await caller();
 copy.host.SVClientAddressCoordinator=f.host.SVClientAddressCoordinator;
 const results=await Promise.allSettled([f.save(),copy.save()]);
 a.equal(results.filter(r=>r.status==='fulfilled').length,1);
 a.equal(results.find(r=>r.status==='rejected').reason.reason,'stale');
 a.equal(Object.keys(f.store.image.sv_client_address_trial).length,1);
 a.equal(Object.keys(f.store.image.sv_ot_fields_audit.o).length,1);
});
