'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture,clone,get}=require('./helpers/v4-hr-continuity.fixture.cjs'),{load}=require('./helpers/app-functions.cjs');
async function until(check){for(let i=0;i<100;i++){if(check())return;await new Promise(setImmediate);}assert.fail('Expected synthetic transport state not reached');}
test('V4-19 existing payroll with advance remains read-only and a concurrent revision retires the next review before decoding',async()=>{
 const f=fixture(),c=f.c,before=clone(f.state);c.Date=class extends Date{constructor(...args){super(...(args.length?args:[2026,11,3,12]));}};c._empleadosDatosListos=true;c._empleadosCargaError='';
 const reads=[];let decoded=0,held=false,release;
 c.fetch=async(url,options)=>{assert.equal(options.method,'GET');assert.equal(options.cache,'no-store');const path=new URL(url).pathname.slice(1,-5);assert.equal(path,'sisventas/haberes/e/2026_11');reads.push(path);if(held)await new Promise(r=>release=r);return{ok:true,json:async()=>{decoded++;return clone(get(f.state,path));}};};
 const api=require('../js/modules/payroll-pending-review').create(c),results=await Promise.all([api.review(),api.review()]);assert.ok(results.every(r=>r.status==='complete'&&r.pending.length===0));assert.equal(reads.length,1);assert.equal(decoded,1);assert.deepEqual(f.state,before);assert.equal(f.attempts.length,0);
 held=true;const pending=api.review();await until(()=>reads.length===2);c.PERMISOS_ROLES.admin.indiceRevision++;release();assert.equal((await pending).status,'cancelled');assert.equal(decoded,1,'Retired response must not be decoded');assert.deepEqual(f.state,before);assert.equal(f.attempts.length,0);
 f.allow(false);assert.equal((await api.review()).status,'denied');assert.equal(reads.length,2);
});
test('V4-20 real vacation save and availability service reject overlapping OT reprogramming and stale concurrent response',async()=>{
 const f=fixture(),c=f.c,before=clone(f.state.sisventas.haberes);await c.guardarPeriodoVac();assert.equal(Object.keys(f.state.sisventas.vacaciones).length,2);assert.equal(f.attempts.length,1);
 load(c,['_normalizarNombreVacaciones','_empleadoPorNombreVacaciones','periodoVacacionesPara','svConsultarDisponibilidadVacaciones','otEstadoNormalizado','otEstaCerrada','agGuardarReprogramacion']);
 const db={ref:path=>({get:async()=>({val:()=>path==='sv_chat_roles/u'?{activo:true,rol:'admin'}:path==='sv_permisos/admin'?{bloqueados:[]}:clone(get(f.state,path))})})};
 const queries=[],api=require('../cotizador/employee-availability').createEmployeeAvailability({auth:{verifyIdToken:async(t,r)=>{assert.equal(t,'fixture-token');assert.equal(r,true);return{uid:'u'};}},db,queryFrom:async(path,field,start)=>{assert.equal(path,'sisventas/vacaciones');assert.equal(field,'hasta');queries.push(start);return Object.fromEntries(Object.entries(f.state.sisventas.vacaciones).filter(([,r])=>r.hasta>=start));}});
 let held=false,release,requests=0,fieldLoads=0,fieldSaves=0;c.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://fixture.invalid'};c.SVServiceAuth={headers:async()=>({Authorization:'Bearer fixture-token'})};c.svPuedeLeerDominio=()=>false;c.permisoModulo=k=>k==='ordentrabajo';c.fetch=async(url,opts)=>{const target=new URL(url);assert.equal(target.pathname,'/laboral/disponibilidad');assert.equal(opts.cache,'no-store');await api.authorize({headers:{authorization:opts.headers.Authorization}});const date=target.searchParams.get('fecha'),periodos=await api.read(date);requests++;if(held)await new Promise(r=>release=r);return{ok:true,json:async()=>({ok:true,fecha:date,periodos})};};
 c.SVAgendaTimeLayout=require('../js/modules/agenda-time-layout.v1');
 c.AG_REPROGRAMAR='ot';c.otData=[{fbKey:'ot',tecnico:'Persona ficticia',fecha:'2026-12-19',estado:'pendiente'}];c.agGetTodosEventos=()=>[];c.SVOTFields={load:async()=>{fieldLoads++;assert.fail('Unavailable technician must be blocked before OT field load');},save:async()=>{fieldSaves++;assert.fail('No OT save while unavailable or stale');}};f.node('ag-r-fecha').value='2026-12-22';f.node('ag-r-inicio').value='10:00';f.node('ag-r-fin').value='11:00';
 await c.agGuardarReprogramacion();assert.equal(requests,1);assert.deepEqual(queries,['2026-12-22']);assert.equal(c._vacDisponibilidad.length,2);assert.ok(c.periodoVacacionesPara('Persona ficticia','2026-12-22'));assert.equal(fieldLoads,0);assert.equal(fieldSaves,0);assert.equal(c.otData[0].fecha,'2026-12-19');
 held=true;f.node('ag-r-fecha').value='2026-12-28';const pending=c.agGuardarReprogramacion();await until(()=>requests===2);c.PERMISOS_ROLES.admin.indiceRevision++;release();await pending;assert.equal(fieldLoads,0);assert.equal(fieldSaves,0);assert.equal(c.otData[0].fecha,'2026-12-19');assert.deepEqual(f.state.sisventas.haberes,before);assert.equal(f.attempts.length,1);
});

test('V4-20 períodos inclusivos y técnicos homónimos con licencia superpuesta',async()=>{
 const f=fixture(),c=f.c;
 load(c,['_normalizarNombreVacaciones','_empleadoPorNombreVacaciones','periodoVacacionesPara']);
 await c.guardarPeriodoVac();
 c.svPuedeLeerDominio=()=>true;
 c._vacPeriodos=Object.values(f.state.sisventas.vacaciones);
 for(const date of ['2026-12-21','2026-12-22','2026-12-24']){
  assert.ok(c.periodoVacacionesPara('Persona ficticia',date,'e'));
  assert.equal(c.periodoVacacionesPara('Persona ficticia',date,'otro'),null);
 }
 assert.equal(c.periodoVacacionesPara('Persona ficticia','2026-12-28','e'),null);
});
for(const [field,value]of [['vac-desde','2026-02-30'],['vac-hasta','2026-12-32'],['vac-dias','2.9']])
 test('V4-20 no persiste un período inválido: '+value,async()=>{
  const f=fixture(),before=clone(f.state);
  f.node(field).value=value;
  await f.c.guardarPeriodoVac();
  assert.equal(f.attempts.length,0);assert.deepEqual(f.state,before);
 });
