'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const {open}=require('./helpers/client-address-exclusive-trial.cjs');
const List=require('../cotizador/record-list-model'),Fields=require('../cotizador/ot-fields-model');
const {digest}=require('../cotizador/labor-guard');
const input={clientKey:'c',address:'Nueva'};
async function fixture(){
 const row={id:'C',nombre:'Nombre ficticio',dir:'Uno',direccion:'Uno',tel:'111',activo:true,activoRevision:3};
 const index={clienteKey:'g',sedeKey:'sede_c'};
 const group={esquema:1,principalLegacyFbKey:'c',nombre:row.nombre,legacyFbKeys:['c'],cantidadSedes:1,sedes:{sede_c:{legacyFbKey:'c',legacyId:'C',direccion:'Uno',nombreOriginal:row.nombre,telefono:'111',activo:true}}};
 const ot={id:'O',clienteFbKey:'c',dir:'Uno',estado:'pendiente',materiales:[{qty:3}],_svListRevision:7,_svListOperation:'prev',notas:'preservar',fotos:['ficticio'],tsUltimaEdicion:123,usuarioUltimaEdicion:'prev'};
 const orders={o:ot,other:{...ot,id:'O2',estado:'programada'},closed:{...ot,id:'O3',estado:'completada'},custom:{...ot,id:'O4',direccionPersonalizada:true},foreign:{...ot,id:'O5',clienteFbKey:'x'}};
 const {state:image}=await createCoordinatedBackend({clientes:{c:row,x:{id:'X',nombre:'Otro'}},clientes_unificados:{g:group},clientes_unificados_indice:{c:index},ordenes_trabajo:orders});
 image.sv_permisos={admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true,ordentrabajo:true},acciones:{clientes:{editar:true},ot:{editar:true,editarDatosAdministrativos:true}}}};
 image.sv_record_list_config={schema:1,ready:true};
 (image.sisventas.listados_resumen??={}).ordenes_trabajo={_svCoverage:{schema:1,ready:true,baselineCount:Object.keys(orders).length,sourceHash:digest(orders)},...Object.fromEntries(Object.entries(orders).map(([k,v])=>[k,List.summary('ordenes_trabajo',v)]))};
 const store={kind:'v4-fictional',image,reviews:new Map()};
 const session={uid:'u',authUid:'u',sessionId:'sess',accessVersion:1};
 const start=checkpoint=>open({kind:'v4-fictional',store,session:()=>session,checkpoint});
 return {store,session,start,image,orders};
}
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
