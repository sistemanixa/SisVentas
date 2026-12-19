'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app.js').readActiveApp();
const policy=require('../js/core/domain-read-policy');
const client=require('../js/core/permission-index');
const session=require('../js/core/v4/session');
const defaults=vm.runInNewContext(source.match(/var PERMISOS_DEFAULT = \{[\s\S]*?\n\};[\s\S]*?(?=var PERMISOS_ROLES = JSON.parse)/)[0]+'\nPERMISOS_DEFAULT');
const catalog=vm.runInNewContext(source.match(/var TODOS_MODULOS = \[[\s\S]*?\];/)[0]+'\nTODOS_MODULOS');
function setup(role){
 const app={options:{databaseURL:'https://demo.invalid'}};
 const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'u',currentRole:role,
  currentUser:'Demo',fbApp:app,fbAuth:{app,currentUser:{uid:'u'}},fbDB:{app},
  PERMISOS_DEFAULT:defaults,TODOS_MODULOS:catalog,SVDomainReads:policy,AbortController};
 root.window=root;const timers=[];root.setTimeout=(fn,ms)=>{const h=setTimeout(fn,ms);timers.push(h);return h};
 load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','svPuedeLeerDominio']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/access-control'),'utf8'),root);
 const s=session.bind(root);return {root,s,cleanup:()=>{timers.forEach(clearTimeout);s.dispose()}};
}
const idx=client;
function fixture(role){
 const {root,s,cleanup}=setup(role);
 root.PERMISOS_ROLES=idx.build(defaults);
 root.proveedoresData=[{fbKey:'ext',pais:'Paraguay'}];
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/action-permissions'),'utf8'),root);
 load(root,['origenProveedorProducto','proveedorVisibleEnProducto']);
 return {root,s,cleanup};
}
const actions=['productos.editar','productos.agregarProveedor','productos.verProveedoresExterior','proveedores.editar','proveedores.eliminar'];
for(const role of Object.keys(defaults))test('Policy and viewer '+role,t=>{
 const {root,s,cleanup}=fixture(role);
 t.after(cleanup);
 const actor=s.capture(),editable=['admin','administrativo'].includes(role);
 const visible=()=>root.proveedorVisibleEnProducto({proveedorKey:'ext',pais:'Argentina'});
 const state=()=>actions.map(k=>s.canWrite(s.capture(),k));
 t.diagnostic(JSON.stringify({role,open:['productos','proveedores'].map(k=>s.canOpen(actor,k)),read:['productos','proveedores'].map(k=>s.canRead(actor,k)),actions:state(),foreign:visible()}));
 assert.deepEqual(['productos','proveedores'].map(k=>s.canOpen(actor,k)),[role!=='tecnico',editable]);
 assert.deepEqual(['productos','proveedores'].map(k=>s.canRead(actor,k)),[true,editable]);
 assert.equal(visible(),editable);
 assert.equal(root.proveedorVisibleEnProducto({proveedorKey:'local',pais:'Argentina'}),true);
 assert.deepEqual(state(),[editable,editable,editable,editable,role==='admin']);
 root._impersonacionOriginal={uid:'u',usuarioFbKey:'view'};
 assert.equal(s.current(actor),false);
 assert.equal(s.capture().viewing,true);
 assert.ok(state().every(x=>!x));
 t.diagnostic(JSON.stringify({role,viewForeign:visible(),viewModule:root.tienePermiso('productos.editar')}));
});
for(const blocked of ['productos','proveedores'])test('Independent module '+blocked, t=>{
 const {root,s,cleanup}=fixture('administrativo');t.after(cleanup);
 const actor=s.capture(),cfg=root.PERMISOS_ROLES.administrativo;
 cfg.bloqueados.push(blocked);cfg.indiceRevision++;
 assert.equal(s.current(actor),false);
 for(const name of ['productos','proveedores']){
  assert.equal(s.canOpen(s.capture(),name),name!==blocked);
  assert.equal(s.canWrite(s.capture(),name+'.editar'),name!==blocked);
 }
 assert.equal(root.proveedorVisibleEnProducto({proveedorKey:'ext'}),blocked!=='productos');
});
test('Individual action revocation without revision change',t=>{
 const {root,s,cleanup}=fixture('administrativo');t.after(cleanup);
 const actor=s.capture();
 root.PERMISOS_ROLES.administrativo.acciones={productos:{verProveedoresExterior:false,agregarProveedor:false}};
 assert.equal(s.current(actor),false);
 assert.equal(root.proveedorVisibleEnProducto({proveedorKey:'ext'}),false);
 assert.equal(s.canWrite(s.capture(),'productos.agregarProveedor'),false);
 assert.equal(s.canWrite(s.capture(),'proveedores.editar'),true);
});
const changes={role:r=>r.currentRole='tecnico',user:r=>r.currentUserUid='v',base:r=>r.fbDB={app:r.fbApp},revision:r=>r.PERMISOS_ROLES.admin.indiceRevision++,view:r=>r._impersonacionOriginal={uid:'u'},session:r=>r._svOperacionesSesionEpoch=1};
for(const [name,change] of Object.entries(changes))test('Provider pre-send '+name,async t=>{
 const {root,s,cleanup}=fixture('admin');t.after(cleanup);
 let sends=0;root.fbRef=()=>({});root.fbUpdate=()=>sends++;
 const actor=s.capture();
 assert.equal(s.canWrite(actor,'proveedores.editar'),true);
 const pending=require('../js/core/provider-writes').update(root,'demo',{nombre:'Demo'});
 change(root);
 await assert.rejects(pending,/sesión/);
 assert.equal(s.canWrite(actor,'proveedores.editar'),false);
 assert.equal(sends,0);
});
