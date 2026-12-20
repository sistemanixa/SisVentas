'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const Index=require('../js/core/permission-index');
function data(){
 return Index.build({_version:7,admin:{bloqueados:[],acciones:{ventas:{crear:false}}},
  vendedor:{bloqueados:['configuracion'],permitidos:['kits']}});
}
function setup(){
 const c={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  route:'roles',svRutaPermisos:()=>c.route,fbRef:(_,p)=>p,fbGet:async()=>({val:()=>c.answer}),
  applyRole:()=>c.applied++,applied:0,structuredClone,console,
  PERMISOS_DEFAULT:{admin:{bloqueados:[]},vendedor:{bloqueados:[]}},MODULOS_AGREGADOS_A_PERMISOS:[]};
 c.window=c;c.PERMISOS_ROLES=structuredClone(c.PERMISOS_DEFAULT);
 vm.createContext(c);
 for(const name of ['normalizarPermisosRolesGuardados','aplicarPermisosRolesGuardados','cargarPermisosRoles']){
  const start=source.indexOf('function '+name+'(');
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),c);
 }
 return c;
}
for(const [name,change] of Object.entries({
 zero:d=>d.admin.indiceRevision=0,text:d=>d.admin.indiceRevision='1',missing:d=>delete d.admin.indiceRevision,
 noIndex:d=>delete d.admin.indiceModulos,type:d=>d.admin.indiceModulos.venta='true'
}))test('Primera lectura indexada inválida '+name,async()=>{
 const c=setup();c.answer=data();change(c.answer);
 a.equal(await c.cargarPermisosRoles(),false);a.equal(c.applied,0);
});
for(const [name,change] of Object.entries({
 action:d=>d.admin.acciones.ventas.crear=true,module:d=>d.vendedor.indiceModulos.configuracion=true,
 blocked:d=>d.vendedor.bloqueados=[],extra:d=>d.vendedor.permitidos.push('otro'),
 previous:d=>delete d.admin
}))test('Respuesta divergente sin nueva revisión '+name,async()=>{
 const c=setup();c.answer=data();a.equal(await c.cargarPermisosRoles(),true);
 const old=c.PERMISOS_ROLES;c.answer=data();change(c.answer);
 a.equal(await c.cargarPermisosRoles(),false);a.equal(c.applied,1);a.equal(c.PERMISOS_ROLES,old);
});
test('Mismos permisos en distinto orden de propiedades, avance y cambio de base',async()=>{
 const c=setup();c.answer=data();a.equal(await c.cargarPermisosRoles(),true);
 c.answer.admin.indiceModulos=Object.fromEntries(Object.entries(c.answer.admin.indiceModulos).reverse());
 a.equal(await c.cargarPermisosRoles(),true);
 c.answer=Index.build(c.answer);c.answer.admin.acciones.ventas.crear=true;
 a.equal(await c.cargarPermisosRoles(),true);
 c.fbDB={};c.answer=data();a.equal(await c.cargarPermisosRoles(),true);
 a.equal(c.PERMISOS_ROLES.admin.indiceRevision,1);
});
test('Primera lectura histórica conserva su normalización',async()=>{
 const c=setup();c.answer={admin:{bloqueados:['kits']}};
 a.equal(await c.cargarPermisosRoles(),true);a.ok(c.PERMISOS_ROLES.admin.bloqueados.includes('kits'));
});
test('Cambiar ruta durante la primera consulta descarta el resultado',async()=>{
 const c=setup();c.answer=data();const p=c.cargarPermisosRoles();c.route='otra';
 a.equal(await p,false);a.equal(c.applied,0);
});
test('Editor real descarta la misma revisión divergente y acepta un reintento coherente',async()=>{
 const c=setup();c.answer=data();a.equal(await c.cargarPermisosRoles(),true);
 const previous=c.PERMISOS_ROLES,panel={setAttribute(k,v){this[k]=v;}};
 const doc=new EventTarget();doc.getElementById=()=>panel;let end,rendered=0;
 Object.assign(c,{document:doc,requestAnimationFrame:fn=>queueMicrotask(fn),setTimeout,clearTimeout,
  SisVentas:{carga:{mostrar:()=>()=>end.resolve()}},_renderTablaRolesUI:()=>rendered++});
 const i=source.indexOf('function svCapturarContextoOperacion()');
 vm.runInContext(source.slice(i,source.indexOf('\n}',i)+2),c);
 vm.runInContext(source.slice(source.indexOf('var _svRolesCerrarCarga'),source.indexOf('function _renderTablaRolesUI')),c);
 async function show(){end=Promise.withResolvers();c.renderTablaRoles();await end.promise;a.equal(panel['aria-busy'],'false');}
 c.answer=data();c.answer.admin.acciones.ventas.crear=true;
 await show();a.equal(rendered,0);a.equal(c.PERMISOS_ROLES,previous);a.equal(c._svRolesListos,false);
 a.equal(c._svRolesLoadedRaw,null);a.match(panel.innerHTML,/Reintentar/);
 c.answer=data();await show();a.equal(rendered,1);a.equal(c._svRolesListos,true);
});
test('No instala una lectura de otro origen sobre el mismo handle',async()=>{
 const c=setup();c.answer=data();c.fbDB.app={options:{databaseURL:'https://a.invalid'}};
 const pending=c.cargarPermisosRoles();c.fbDB.app.options.databaseURL='https://b.invalid';
 a.equal(await pending,false);a.equal(c.applied,0);
});
test('Ausencia de bloqueados y lista vacía no son intercambiables para Dashboard',async()=>{
 const c=setup();c.answer=data();a.equal(await c.cargarPermisosRoles(),true);
 delete c.answer.admin.bloqueados;a.equal(await c.cargarPermisosRoles(),false);
 a.equal(c._svDashboardRawBlockedPresence.admin.present,true);
});
