'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const Index=require('../js/core/permission-index.js');
function fixture(){
 const initial=Index.build({_version:7,admin:{bloqueados:[],permitidos:['stockoficina']},externo:{custom:true}},['stockoficina']);
 const doc=new EventTarget(),el={setAttribute(){},textContent:'roles'};
 doc.getElementById=()=>el;
 const c={document:doc,structuredClone,setTimeout,clearTimeout,console,fbDB:{},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',
  PERMISOS_DEFAULT:{admin:{bloqueados:[],permitidos:[]}},PERMISOS_VERSION_ACTUAL:7,PERMISOS_ROLES:structuredClone(initial),
  SVPermissionIndex:Index,actual:initial,_svRolesLoadedRaw:structuredClone(initial),_svRolesListos:true,_svRolesGuardando:false,
  writes:0,applied:0,svRutaPermisos:()=> 'roles',fbRef:(_,p)=>p,notify(){},svConfirm:async()=>true,applyRole(){},
  aplicarPermisosRolesGuardados(data){c.applied++;c.PERMISOS_ROLES=data;},renderTablaRoles(){},
  fbOnValue(_,cb){queueMicrotask(cb);return ()=>{};},
  fbSet:async(_,data)=>{c.writes++;c.actual=data;},
  fbRunTransaction:async(_,update)=>{const next=update(structuredClone(c.actual));if(next===undefined)return {committed:false};
   c.actual=next;c.writes++;return {committed:true,snapshot:{val:()=>next}};}
 };
 c.window=c;vm.createContext(c);
 for(const name of ['cargarPermisosRoles','svCapturarContextoOperacion','svTransaccionConEstadoActual','svPostventaEsperar','restaurarPermisosDefault']){
  const i=source.indexOf('function '+name+'(');assert.ok(i>0);
  vm.runInContext(source.slice(name==='restaurarPermisosDefault'?i-6:i,source.indexOf('\n}',i)+2),c);
 }
 vm.runInContext(source.match(/^function _svRolesFingerprint.*$/m)[0],c);
 return c;
}
for(const [event,change] of Object.entries({base:c=>c.fbDB={},usuario:c=>c.fbAuth.currentUser={uid:'u'},rol:c=>c.currentRole='vendedor',sesion:c=>c._svOperacionesSesionEpoch=1,revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++})){
 test('Lectura tardía descartada al cambiar '+event,async()=>{
  const c=fixture();c.fbGet=async()=>({val:()=>c.actual});const p=c.cargarPermisosRoles();change(c);
  assert.equal(await p,false);assert.equal(c.applied,0);
 });
 test('Restauración cancelada al cambiar '+event,async()=>{
  const c=fixture();const p=c.restaurarPermisosDefault();change(c);await p;assert.equal(c.writes,0);assert.equal(c.applied,0);
 });
}
test('Restaurar conserva la edición de otro operador',async()=>{
 const c=fixture();const p=c.restaurarPermisosDefault();c.actual.admin.indiceRevision++;await p;
 assert.equal(c.writes,0);assert.equal(c.applied,0);
});
test('Restauración única mantiene revisión creciente y perfil externo',async()=>{
 const c=fixture(),old=structuredClone(c.actual);await Promise.all([c.restaurarPermisosDefault(),c.restaurarPermisosDefault()]);
 assert.equal(c.writes,1);assert.equal(c.applied,1);assert.equal(c.actual.admin.indiceRevision,old.admin.indiceRevision+1);
 assert.equal(c.actual.admin.indiceModulos.stockoficina,false);assert.deepEqual(c.actual.externo,old.externo);
});
test('No reaplica ni reenvía al perder acuse después de restaurar',async()=>{
 const c=fixture(),tx=c.fbRunTransaction;c.fbRunTransaction=async(...args)=>{await tx(...args);throw Error('ACK perdido');};
 assert.equal(await c.restaurarPermisosDefault(),false);assert.equal(c.writes,1);assert.equal(c.applied,0);
 assert.equal(c._svRolesListos,false);await c.restaurarPermisosDefault();assert.equal(c.writes,1);
});
test('Rol retirado durante carga no repinta el editor ni conserva el registro anterior',async()=>{
 const c=fixture(),el=c.document.getElementById();let release;
 c.SisVentas={carga:{mostrar:()=>()=>{}}};c.requestAnimationFrame=fn=>fn();
 const loading=new Promise(resolve=>{c.fbGet=()=>new Promise(r=>{release=r;resolve();});});
 c._renderTablaRolesUI=()=>{el.textContent='privado';};
 vm.runInContext(source.slice(source.indexOf('var _svRolesCerrarCarga'),source.indexOf('function _renderTablaRolesUI')),c);
 c.renderTablaRoles();await loading;c.currentRole='vendedor';c.document.dispatchEvent(new Event('sisventas:role-changed'));
 release({val:()=>c.actual});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.applied,0);assert.equal(el.textContent,'');assert.equal(c._svRolesLoadedRaw,null);assert.equal(c._svRolesListos,false);
});
