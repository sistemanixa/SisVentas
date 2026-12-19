'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const providers=require('../js/core/provider-writes');
const actions={
 alta:c=>c.proveedorPersistirGuardar({nombre:'A'}),
 cambio:c=>c.proveedorPersistirActualizar('p',{nombre:'B'}),
 baja:c=>c.proveedorPersistirEliminar('p'),
 lote:c=>providers.batch(c,[{fbKey:'p',changes:{nombre:'A'}}]),
 url:c=>c.productoPersistirActualizar('p',{proveedores:[{url:'https://example.invalid'}]})
};
function setup(){
 const writes=[];
 const c={fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',fbDB:{},currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:1}},
  fbPush:()=>({key:'nuevo'}),fbRef:(db,path)=>({db,path}),fbUpdate:async(ref,changes)=>writes.push({ref,changes}),
  SVProviderWrites:providers,FB_PATHS:{productos:'sisventas/productos'}};
 c.window=c;
 load(c,['conSesionCatalogoVigente','svCapturarContextoOperacion','productosProveedoresV3Invocar','proveedorPersistirGuardar','proveedorPersistirActualizar','proveedorPersistirEliminar','productoPersistirActualizar']);
 return {c,writes};
}
for(const [name,act] of Object.entries(actions)){
 test(name+' mantiene un envío en sesión vigente',async()=>{
  const {c,writes}=setup();await act(c);assert.equal(writes.length,1);assert.equal(writes[0].ref.db,c.fbDB);
 });
 for(const [key,change] of Object.entries({base:c=>c.fbDB={},usuario:c=>c.fbAuth.currentUser={uid:'u'},revision:c=>c.PERMISOS_ROLES.admin.indiceRevision++,sesion:c=>c._svOperacionesSesionEpoch=1,rol:c=>c.currentRole='lector',vista:c=>c._impersonacionOriginal={}})){
  test(name+' retira escritura al cambiar '+key,async()=>{
   const {c,writes}=setup(),pending=act(c);change(c);
   await assert.rejects(pending,/sesión/);assert.equal(writes.length,0);
  });
 }
}
