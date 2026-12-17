'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const Policy=require('../js/core/purchase-action-policy.v1'),Index=require('../js/core/permission-index'),{functionSource}=require('./helpers/app-functions.cjs');
const cfg=()=>({indiceVersion:2,indiceRevision:7,indiceModulos:{ordenes:true,balancecompra:true,detalle:true},bloqueados:[],acciones:{ordenes:{}}});
const cases=[['manual-order',{},'crearManual'],['edit-order',{},'editarOrden'],['order-status',{status:'enviada'},'marcarEnviada'],['receipt',{},'registrarRecepcion'],['order-reconcile',{},'conciliarCostos'],['order-status',{status:'cancelada'},'cancelarBorrador'],['order-delete',{},'eliminarBorrador'],['order-cancel-received',{},'anularRecepcion'],['recover-journal',{target:'order'},'recuperarOperacion']];
test('el mismo modelo browser y servidor conserva los permisos anteriores sin habilitar recepciones nuevas',()=>{
 assert.equal(fs.readFileSync(path.join(__dirname,'../js/core/purchase-action-policy.v1.js'),'utf8'),fs.readFileSync(path.join(__dirname,'../cotizador/commercial-models/purchase-action-policy.v1.js'),'utf8'));
 const permissions=cfg();permissions.acciones.ordenes.editar=true;
 for(const [kind,input,action]of cases){assert.equal(Policy.action(kind,input),action);assert.equal(Policy.allowed({role:'administrativo',permissions,kind,input}),kind==='manual-order');assert.equal(Policy.allowed({role:'admin',permissions,kind,input}),true);}
 permissions.acciones.ordenes.eliminar=false;assert.equal(Policy.allowed({role:'admin',permissions,kind:'order-delete'}),false);
});
for(const role of Policy.roles)test('las nueve acciones de '+role+' respetan su casilla y el módulo',()=>{
 for(const [kind,input,action]of cases){const permissions=cfg();permissions.acciones.ordenes[action]=true;assert.equal(Policy.allowed({role,permissions,kind,input}),true);permissions.acciones.ordenes[action]=false;assert.equal(Policy.allowed({role,permissions,kind,input}),false);permissions.acciones.ordenes[action]=true;permissions.indiceModulos.ordenes=false;assert.equal(Policy.allowed({role,permissions,kind,input}),false);permissions.indiceModulos.ordenes=true;permissions.bloqueados=['ordenes'];assert.equal(Policy.allowed({role,permissions,kind,input}),false);}
});
test('acciones desconocidas y recuperación de otra clase no autorizan operaciones',()=>{
 const permissions=cfg();permissions.acciones.ordenes.registrarRecepcion=true;
 assert.equal(Policy.allowed({role:'administrativo',permissions,kind:'resolve',original:{kind:'receipt',input:{}}}),true);
 for(const original of [null,{kind:'resolve',input:{}},{kind:'order-delete',input:{}}])assert.equal(Policy.allowed({role:'administrativo',permissions,kind:'resolve',original}),false);
 for(const [kind,input]of [['unknown',{}],['order-status',{status:'recibida'}],['recover-journal',{target:'unknown'}]])assert.equal(Policy.allowed({role:'admin',permissions,kind,input}),false);
 assert.equal(Policy.allowed({role:'distribuidora',permissions,kind:'receipt'}),false);
 assert.equal(Policy.allowed({role:'administrativo',permissions,kind:'confirm'}),false);
});
test('Roles muestra las nueve casillas con nombres claros y lee la configuración vigente',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../js/modules/action-permissions.js'),'utf8'),end=source.indexOf('  window.tienePermiso =');assert(end>0);
 const permissions=cfg(),w={SVPurchaseActionPolicy:Policy,PERMISOS_ROLES:{administrativo:permissions}};vm.runInNewContext(source.slice(0,end)+'\n})();',{window:w});
 const keys=Object.keys(w.SISVENTAS_PERMISOS_ACCION).filter(k=>k.startsWith('ordenes.'));assert.equal(keys.length,9);
 for(const key of Object.keys(Policy.actions)){assert.equal(w.SISVENTAS_PERMISOS_ACCION['ordenes.'+key].label,Policy.actions[key]);assert.equal(w.svValorPermisoRol('ordenes.'+key,'administrativo'),false);}
 permissions.acciones.ordenes.registrarRecepcion=true;assert.equal(w.svValorPermisoRol('ordenes.registrarRecepcion','administrativo'),true);permissions.acciones.ordenes.registrarRecepcion=false;assert.equal(w.svValorPermisoRol('ordenes.registrarRecepcion','administrativo'),false);
});
function rolesFixture(mutator){let actual={_version:1,admin:cfg(),administrativo:{...cfg(),notaConservada:'metadato'},rolExterno:{soloCatalogo:true}},saved=null,notes=[],applied=0;const base=structuredClone(actual),user={uid:'admin-fixture'},w={currentRole:'admin',currentUserUid:user.uid,_svOperacionesSesionEpoch:7,fbDB:{},fbAuth:{currentUser:user},_svRolesListos:true,_svRolesGuardando:false,_svRolesLoadedRaw:base,PERMISOS_ROLES:structuredClone(actual),PERMISOS_VERSION_ACTUAL:1,SVPermissionIndex:Index,document:{addEventListener(){},removeEventListener(){},querySelectorAll:()=>[{dataset:{rol:'admin',mod:'ordenes'},checked:true},{dataset:{rol:'administrativo',mod:'ordenes'},checked:true},{dataset:{rol:'administrativo',perm:'ordenes.registrarRecepcion'},checked:true}]},notify:m=>notes.push(m),esModuloNuevoSinRegistro:()=>false,svRutaPermisos:()=> 'sv_permisos',fbRef:(_db,p)=>p,aplicarPermisosRolesGuardados:()=>applied++,structuredClone,setTimeout,clearTimeout,console};w.window=w;let warm=false;w.fbOnValue=(_ref,callback)=>{warm=true;queueMicrotask(callback);return ()=>{};};w.fbRunTransaction=async(_ref,update)=>{mutator?.(w,actual);const next=update(warm?structuredClone(actual):null);if(next===undefined)return {committed:false,snapshot:{val:()=>actual}};saved=next;actual=next;return {committed:true,snapshot:{val:()=>actual}};};vm.createContext(w);vm.runInContext(functionSource('_svRolesFingerprint')+'\n'+functionSource('guardarPermisosRoles')+'\n'+functionSource('svTransaccionConEstadoActual')+'\n'+functionSource('svPostventaEsperar'),w);return {w,notes,get saved(){return saved;},get applied(){return applied;},get actual(){return actual;}};}
test('guardar Roles sólo persiste las casillas elegidas e incrementa revisión mediante CAS',async()=>{const f=rolesFixture();assert.equal(await f.w.guardarPermisosRoles(),true);assert.equal(f.saved.administrativo.acciones.ordenes.registrarRecepcion,true);assert.equal(f.saved.administrativo.indiceRevision,8);assert.equal(f.applied,1);assert.equal(f.saved.administrativo.notaConservada,'metadato');assert.deepEqual(f.saved.rolExterno,{soloCatalogo:true});});
test('otro cambio concurrente en Roles o el cierre de sesión no se sobrescriben',async()=>{
 for(const mutate of [(_w,a)=>{a.administrativo.indiceRevision++;a.administrativo.acciones.ordenes.eliminarBorrador=false;},w=>{w._svOperacionesSesionEpoch++;}]){const f=rolesFixture(mutate);assert.equal(await f.w.guardarPermisosRoles(),false);assert.equal(f.saved,null);assert.equal(f.applied,0);assert(f.notes.some(m=>/Recargá Roles/.test(m)));}
});

test('Roles descarta confirmación tardía después de cambiar la base o el usuario',async()=>{
 for(const retire of [w=>{w.fbDB={};},w=>{w.currentUserUid='otro';}]){
  const f=rolesFixture(),w=f.w,transaction=w.fbRunTransaction;
  const before=structuredClone(w._svRolesLoadedRaw);
  w.fbRunTransaction=async(...args)=>{const result=await transaction(...args);retire(w);return result;};
  assert.equal(await w.guardarPermisosRoles(),false);
  assert.equal(f.applied,0);assert.deepEqual(w._svRolesLoadedRaw,before);
  assert.equal(f.notes.length,0);assert.equal(w._svRolesGuardando,false);
 }
});
test('Roles cancela antes de escribir cuando cambia la conexión',async()=>{
 const f=rolesFixture(w=>{w.fbDB={};});
 assert.equal(await f.w.guardarPermisosRoles(),false);assert.equal(f.saved,null);
});
test('Roles descarta propuesta ante revisión, retiro de la tabla o cambio de ruta',async()=>{
 for(const change of [w=>w.PERMISOS_ROLES.admin.indiceRevision++,w=>w._svRolesListos=false,w=>w.svRutaPermisos=()=> 'otra']){
  const f=rolesFixture(change);
  assert.equal(await f.w.guardarPermisosRoles(),false);assert.equal(f.saved,null);assert.equal(f.applied,0);
 }
});
test('Roles requiere recarga después de perder la confirmación de una edición',async()=>{
 const f=rolesFixture(),tx=f.w.fbRunTransaction;let sent=0;
 f.w.fbRunTransaction=async(...args)=>{sent++;await tx(...args);throw Error('ACK');};
 assert.equal(await f.w.guardarPermisosRoles(),false);await f.w.guardarPermisosRoles();
 assert.equal(sent,1);assert.equal(f.applied,0);assert.equal(f.actual.admin.indiceRevision,8);
});
