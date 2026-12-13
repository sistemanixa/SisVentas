'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
function fixture(){
 const row={nombre:'Paquete',codigo:'KIT-001',componentes:[{pid:'p',cantidad:1,costo:9}],ts:1};
 const state={kits:{k:structuredClone(row)},ventas:{v:{kit:'KIT-001',costo:9,precio:18,comision:2}},stock:{p:{general:7,stockFlowRevision:5}}};
 const el={},messages=[],writes=[];
 const c={structuredClone,currentUser:'Test',
  fbUpdate:async(ref,data)=>{writes.push(ref);Object.assign(state.kits.k,data);},
  fbRemove:async ref=>{writes.push(ref);delete state.kits.k;},currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},_svOperacionesSesionEpoch:1,
  KITS_DATA:{k:structuredClone(row)},_kitEditandoFbKey:null,_kitComponentesActual:[],_svKitCostCaptures:new WeakMap(),_svKitEdicion:null,
  prodData:{p:{fbKey:'p',unidad:'Unidad'}},_cfgVmCostoActualArs:()=>10,
  SVCommercialMoney:require('../js/core/commercial-money.v1'),permisoModulo:m=>m==='kits',tienePermiso:p=>['kits.editar','kits.eliminar'].includes(p),
  document:{getElementById:id=>el[id]??={value:''}},_set2:(id,v)=>c.document.getElementById(id).value=v,
  renderComponentesKit(){},calcKitTotales(){},poblarCategoriasKit(){},_hide(){},_block(){},volverListaKits(){},svConfirm:async()=>true,notify:m=>messages.push(m),
  fbRef:(_,path)=>{assert.equal(path,'sisventas/kits/k');return path;},fbGet:async()=>({val:()=>structuredClone(state.kits.k)}),
  fbRunTransaction:async(ref,transform,options)=>{
   assert.equal(options.applyLocally,false);const next=transform(structuredClone(state.kits.k));
   if(next===undefined)return {committed:false};
   writes.push(ref);if(next===null)delete state.kits.k;else state.kits.k=structuredClone(next);
   return {committed:true,snapshot:{val:()=>next}};
  }};
 c.window=c;load(c,['svCapturarContextoOperacion','editarKit','guardarKit','eliminarKit','componenteKitVigente','costoKitVigente','precioKitConMargen','cantidadComponenteKitValida','validarCantidadesKit']);
 vm.runInContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),c);
 c.editarKit('k');c._kitComponentesActual[0].cantidad=2;
 return {c,state,messages,writes};
}
test('V4-16 editar y eliminar el kit vendido preserva venta, comisión y saldo físico',async()=>{
 const {c,state,writes}=fixture(),before=structuredClone(state);
 await c.guardarKit();assert.equal(state.kits.k.componentes[0].cantidad,2);assert.equal(state.kits.k.costoTotal,20);
 c.KITS_DATA.k=structuredClone(state.kits.k);await c.eliminarKit('k');
 assert.equal(writes.length,2);assert.equal(state.kits.k,undefined);
 assert.deepEqual(state.ventas,before.ventas);assert.deepEqual(state.stock,before.stock);
});
test('V4-16 una actualización del listado no sustituye el original del formulario',async()=>{
 const {c,state,writes}=fixture();state.kits.k.nombre='Desde otro puesto';c.KITS_DATA.k=structuredClone(state.kits.k);
 await c.guardarKit();assert.equal(writes.length,0);assert.equal(state.kits.k.nombre,'Desde otro puesto');
});
test('V4-16 cambio durante la confirmación conserva el kit',async()=>{
 const {c,state,writes}=fixture();c.svConfirm=async()=>{state.kits.k.ts++;return true;};
 await c.eliminarKit('k');assert.equal(writes.length,0);assert.equal(state.kits.k.ts,2);
});
test('V4-16 retiro de sesión y permisos impide editar o borrar',async()=>{
 const {c,writes}=fixture();c._svOperacionesSesionEpoch++;await c.guardarKit();
 c.svConfirm=async()=>{c.tienePermiso=()=>false;return true;};await c.eliminarKit('k');assert.equal(writes.length,0);
});

test('V4-16 dos guardados simultáneos de la misma ficha escriben una vez',async()=>{
 const {c,writes}=fixture();
 await Promise.all([c.guardarKit(),c.guardarKit()]);assert.equal(writes.length,1);
});
test('V4-16 no reutiliza el permiso de borrado para crear kits',async()=>{
 const {c,writes}=fixture();
 await assert.rejects(c.SVGuardedWrites.createRecord('sisventas/kits/k',{nombre:'Otro'},()=>true));
 assert.equal(writes.length,0);
});
