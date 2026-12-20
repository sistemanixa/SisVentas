'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const index=require('../js/core/permission-index');
function data(n){
 let table={admin:{bloqueados:[]},vendedor:{bloqueados:['configuracion']}};
 for(let i=0;i<n;i++)table=index.build(table);
 return table;
}
async function read(change){
 const started=Promise.withResolvers(),response=Promise.withResolvers(),closed=Promise.withResolvers();
 const doc=new EventTarget(),panel={setAttribute(k,v){this[k]=v;}};
 doc.getElementById=()=>panel;
 const c={document:doc,currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},
  PERMISOS_ROLES:data(4),route:'roles',svRutaPermisos:()=>c.route,fbRef:(_,p)=>p,
  fbGet:p=>{started.resolve(p);return response.promise;},structuredClone,clearTimeout,setTimeout,
  requestAnimationFrame:fn=>queueMicrotask(fn),SisVentas:{carga:{mostrar:()=>()=>closed.resolve()}},
  renders:0,applied:0,aplicarPermisosRolesGuardados(d){c.applied++;c.PERMISOS_ROLES=d;},
  _renderTablaRolesUI(){c.renders++;}};
 c.window=c;vm.createContext(c);
 const start=source.indexOf('function svCapturarContextoOperacion()');
 vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),c);
 vm.runInContext(source.slice(source.indexOf('var _svRolesCerrarCarga'),source.indexOf('function _renderTablaRolesUI')),c);
 c.renderTablaRoles();a.equal(await started.promise,'roles');
 const answer=data(4);change(c,answer);response.resolve({val:()=>answer});
 await closed.promise;a.equal(panel['aria-busy'],'false');return c;
}
for(const [name,change] of Object.entries({
 oldAdmin:(_,d)=>d.admin.indiceRevision--,oldOther:(_,d)=>d.vendedor.indiceRevision--,
 missing:(_,d)=>delete d.vendedor,invalid:(_,d)=>d.admin.indiceRevision='4',
 switched:c=>c.route='different',newerLocal:c=>c.PERMISOS_ROLES.vendedor.indiceRevision++
}))test('Roles no instala tabla anterior o incompatible '+name,async()=>{
 const c=await read(change);a.equal(c.applied,0);a.equal(c.renders,0);a.equal(c._svRolesListos,false);
 a.equal(c._svRolesLoadedRaw,null);
});
for(const n of [4,5])test('Roles acepta tabla coherente con revisión '+n,async()=>{
 const c=await read((_,d)=>Object.assign(d,data(n)));
 a.equal(c.applied,1);a.equal(c.renders,1);a.equal(c._svRolesListos,true);a.equal(c.PERMISOS_ROLES.admin.indiceRevision,n);
});
