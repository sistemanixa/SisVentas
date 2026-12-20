'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=p=>fs.readFileSync(require.resolve(p),'utf8').replace(/\r/g,'');
const src=require('./helpers/active-app').readActiveApp().source;
const fixture=vm.runInNewContext('('+read('./payment-detail-retirement.test.cjs').split('function fixture(){')[1].split('\n}')[0].replace(/^/,'function fixture(){')+'\n})',{require,EventTarget,structuredClone,vm,fs,TextEncoder});
function fn(name){let i=src.indexOf('function '+name+'(');assert.ok(i>0);return src.slice(i,src.indexOf('\n}',i)+2)}
for(const route of ['directory','load','applyRole','editor','save'])for(const early of [false,true])test(route+' '+(early?'opening':'balance'),async()=>{
 const f=fixture(),e=f.env,events=[],d=e.document;
 const row=n=>({_version:7,admin:{indiceVersion:2,indiceRevision:n,indiceModulos:{detalle:n===1},bloqueados:n===1?[]:['detalle','venta']}});
 e.currentRole='admin';Object.assign(d,{querySelectorAll:()=>[]});
 Object.assign(e,{window:e,console,CustomEvent,svActualizarMasUsados(){},tienePermiso:()=>false,PERMISOS_DEFAULT:{admin:{bloqueados:[]}},svRutaPermisos:()=>'sv_permisos',fbRef:(_,p)=>p,fbGet:async()=>({val:()=>row(2)})});
 for(const key of ['permissions-changed','role-changed','session-ended'])d.addEventListener('sisventas:'+key,()=>events.push(key));
 e.SVCommercialOwnership.contextChanged=()=>{};vm.createContext(e);
 for(const p of ['core/access-control','modules/role-guard'])vm.runInContext(read('../js/'+p+'.js'),e);
 for(const k of ['esAdmin','permisoModulo','rolActualNormalizado','normalizarPermisosRolesGuardados','aplicarPermisosRolesGuardados','applyRole','cargarPermisosRoles'])vm.runInContext(fn(k),e);
 e.aplicarPermisosRolesGuardados(row(1),true);
 const job=f.open();await f.started;
 if(!early){f.deliver();await job;assert.equal(f.panel.textContent,'Saldo 80')}
 if(route==='directory'){
  let update;
  Object.assign(e,{SV_USER_DIRECTORY_V2:true,AbortSignal,SISVENTAS_FUNCTIONS:{cotizadorProveedor:'memory'},fetch:async()=>({ok:true,json:async()=>({ok:true,profile:{uid:'u',rol:'admin'}})}),fbOnValue:(path,cb)=>{assert.equal(path,'sv_chat_roles/u');update=cb;return ()=>{}},svDetenerEscuchasModulo(){},_cerrarInterfacesAlSalir(){},svReiniciarBanderasLectura(){},svReiniciarCargaInicial(){},_limpiarDatosSesionEnMemoria(){}});
  d.body={classList:{add(){}}};vm.runInContext(fn('_bloquearInterfazSinSesion')+'\nasync '+fn('_cancelarAutenticacionParcial'),e);
  e.fbAuth.currentUser.getIdToken=async()=>'';vm.runInContext(read('../js/core/user-directory.js'),e);await e.SVUserDirectory.profile(e.fbAuth.currentUser);
  update({val:()=>({activo:true,rol:'admin'})});assert.deepEqual(events,[]);
  update({val:()=>({activo:true,rol:'tecnico'})});assert.deepEqual(events,['session-ended']);
 }
 else if(route==='load')assert.equal(await e.cargarPermisosRoles(),true);
 else if(route==='applyRole'){e.currentRole='tecnico';e.applyRole()}
 else e.aplicarPermisosRolesGuardados(row(2),route==='editor');
 if(early){f.deliver();await job}
 assert.equal(e.currentUserUid,route==='directory'?'':'u');
 if(!['directory','applyRole'].includes(route)){assert.equal(e.PERMISOS_ROLES.admin.indiceRevision,2);assert.equal(e.permisoModulo('detalle'),false)}
 assert.deepEqual(events,[route==='directory'?'session-ended':route==='editor'||route==='save'?'permissions-changed':'role-changed']);
 assert.ok(!f.panel.textContent);assert.ok(!e._ventaDetalleActual);
});

function roleContext(){
 const events=[];
 const c={currentUserUid:'u',currentRole:'admin',fbDB:{},fbAuth:{currentUser:{uid:'u'}},
  PERMISOS_DEFAULT:{admin:{},vendedor:{}},PERMISOS_ROLES:{},svRutaPermisos:()=>'sv_permisos',
  SisVentas:{Access:{emit:name=>events.push([name,c.PERMISOS_ROLES.admin.indiceRevision])}},
  fbRef:()=>'',fbGet:async()=>({val:()=>c.data}),applyRole:()=>events.push(['role-changed',c.PERMISOS_ROLES.admin.indiceRevision])};
 c.window=c;vm.createContext(c);
 for(const name of ['normalizarPermisosRolesGuardados','aplicarPermisosRolesGuardados','cargarPermisosRoles'])vm.runInContext(fn(name),c);
 const row={bloqueados:['venta','detalle'],acciones:{ventas:{crear:true,editar:false}},indiceModulos:{venta:false,detalle:false},indiceVersion:2,indiceRevision:1};
 c.data={_version:7,admin:row,vendedor:structuredClone(row)};
 c.aplicarPermisosRolesGuardados(c.data,true);
 assert.deepEqual(events,[]);
 return {c,row,events,update:()=>c.aplicarPermisosRolesGuardados(c.data,true)};
}
test('Sin aviso por otro rol, orden, revisión sin cambio de acceso ni snapshot rechazado',()=>{
 const {c,row,events,update}=roleContext();
 c.data.vendedor.indiceRevision++;c.data.vendedor.acciones.ventas.crear=false;update();
 row.bloqueados.reverse();row.indiceRevision++;row.acciones.ventas={editar:false,crear:true};update();
 row.acciones.ventas.crear=false;assert.equal(update(),false);assert.deepEqual(events,[]);
 row.indiceRevision++;update();update();assert.deepEqual(events,[['permissions-changed',3]]);
});
test('Carga general sin applyRole y descarte de sesión sustituida',async()=>{
 const {c,row,events}=roleContext();delete c.applyRole;
 row.indiceRevision++;row.acciones.ventas.crear=false;
 const job=c.cargarPermisosRoles();c.fbAuth.currentUser={uid:'u'};
 assert.equal(await job,false);assert.deepEqual(events,[]);
 assert.equal(await c.cargarPermisosRoles(),true);assert.deepEqual(events,[['permissions-changed',2]]);
});
for(const key of ['actor','role','base','cancel'])test('No reaplica el rol tras cambiar el contexto durante navegación '+key,async()=>{
 const {c,row,events}=roleContext();let active=true;
 row.indiceRevision++;row.acciones.ventas.crear=false;
 c.sv361ApplyRoleGuard=()=>{
  if(key==='actor')c.fbAuth.currentUser={uid:'u'};
  if(key==='role')c.currentRole='vendedor';
  if(key==='base')c.fbDB={};
  if(key==='cancel')active=false;
 };
 assert.equal(await c.cargarPermisosRoles({isCurrent:()=>active}),false);
 assert.deepEqual(events,[]);
});
test('La carga general llama a applyRole una vez con la revisión nueva',async()=>{
 const {c,row,events}=roleContext();row.indiceRevision++;row.acciones.ventas.crear=false;
 assert.equal(await c.cargarPermisosRoles(),true);
 assert.deepEqual(events,[['role-changed',2]]);
});
