'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {load}=require('./helpers/app-functions.cjs');
function fixture(components){
 const row={nombre:'Paquete',codigo:'KIT-001',componentes:components||[{pid:'p',cantidad:1,costo:9}],ts:1};
 const state={kits:{k:structuredClone(row)},ventas:{v:{kit:'KIT-001',componentes:structuredClone(row.componentes),costo:9,precio:18,comision:2}},presupuestos:{previo:structuredClone(row)},stock:{p:{general:7,stockFlowRevision:5}}};
 const el={},messages=[],writes=[];
 const c={structuredClone,currentUser:'Test',
  fbUpdate:async(ref,data)=>{writes.push(ref);Object.assign(state.kits.k,data);},
  fbRemove:async ref=>{writes.push(ref);delete state.kits.k;},currentRole:'admin',currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},_svOperacionesSesionEpoch:1,
  KITS_DATA:{k:structuredClone(row)},_kitEditandoFbKey:null,_kitComponentesActual:[],_svKitCostCaptures:new WeakMap(),_svKitEdicion:null,
  prodData:{p:{fbKey:'p',unidad:'Unidad'}},_cfgVmCostoActualArs:()=>10,
  SVCommercialMoney:require('../js/core/commercial-money.v1'),permisoModulo:m=>m==='kits',tienePermiso:p=>['kits.editar','kits.eliminar'].includes(p),
  document:{querySelectorAll:()=>[],getElementById:id=>el[id]??={value:''}},_set2:(id,v)=>c.document.getElementById(id).value=v,
  renderComponentesKit(){},calcKitTotales(){},poblarCategoriasKit(){},_hide(){},_block(){},volverListaKits(){},svConfirm:async()=>true,notify:m=>messages.push(m),
  fbRef:(_,path)=>{assert.equal(path,'sisventas/kits/k');return path;},fbGet:async()=>({val:()=>structuredClone(state.kits.k)}),
  fbRunTransaction:async(ref,transform,options)=>{
   assert.equal(options.applyLocally,false);const next=transform(structuredClone(state.kits.k));
   if(next===undefined)return {committed:false};
   writes.push(ref);if(next===null)delete state.kits.k;else state.kits.k=structuredClone(next);
   return {committed:true,snapshot:{val:()=>next}};
  }};
 c.window=c;load(c,['svCapturarContextoOperacion','productoComponenteKit','editarKit','guardarKit','eliminarKit','componenteKitVigente','costoKitVigente','precioKitConMargen','cantidadComponenteKitValida','validarCantidadesKit']);
 vm.runInContext(fs.readFileSync('js/core/guarded-writes.js','utf8'),c);
 c.editarKit('k');if(!components)c._kitComponentesActual[0].cantidad=2;
 return {c,state,messages,writes};
}
test('V4-16 editar y eliminar el kit vendido preserva venta, comisión y saldo físico',async()=>{
 const {c,state,writes}=fixture(),before=structuredClone(state);
 await c.guardarKit();assert.equal(state.kits.k.componentes[0].cantidad,2);assert.equal(state.kits.k.costoTotal,20);
 c.KITS_DATA.k=structuredClone(state.kits.k);await c.eliminarKit('k');
 assert.equal(writes.length,2);assert.equal(state.kits.k,undefined);
 assert.deepEqual(state.ventas,before.ventas);assert.deepEqual(state.presupuestos,before.presupuestos);assert.deepEqual(state.stock,before.stock);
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
test('V4-16 dos líneas fraccionadas no redondean cada aporte y conservan el margen sobre la suma',async()=>{
 const {c,state,writes}=fixture([{pid:'p',cantidad:0.1},{pid:'p',cantidad:0.2}]),before=structuredClone(state);
 c.prodData.p.unidad='Metro';c._cfgVmCostoActualArs=()=>0.35;c.editarKit('k');
 c.document.getElementById('kit-margen').value='50';
 await c.guardarKit();
 assert.equal(writes.length,1);assert.equal(state.kits.k.costoTotal,0.11);assert.equal(state.kits.k.precioVenta,0.21);
 assert.deepEqual(state.ventas,before.ventas);assert.deepEqual(state.presupuestos,before.presupuestos);assert.deepEqual(state.stock,before.stock);
});
for(const [kind,component] of Object.entries({
 ausente:{pid:'retirado',codigo:'X',cantidad:2},ambiguo:{codigo:'X',cantidad:1},sinIdentidad:{cantidad:1}
}))test('V4-15 sin costo ni sustitución de producto '+kind,async()=>{
 const {c,writes,state}=fixture([component]);
 c.prodData={p:{fbKey:'p',codigo:'X'},q:{fbKey:'q',codigo:'X'}};
 c.editarKit('k');await c.guardarKit();assert.equal(writes.length,0);
 assert.equal(c.costoKitVigente(state.kits.k),null);
});
test('V4-16 quitar un renglón conserva fracción histórica intacta aunque cambie el índice',async()=>{
 const {c,state,writes}=fixture([{pid:'p',cantidad:1},{pid:'p',cantidad:0.123}]);
 c.prodData.p.unidad='Metro';c._kitComponentesActual.shift();await c.guardarKit();
 assert.equal(writes.length,1);assert.equal(state.kits.k.componentes[0].cantidad,0.123);
});
test('V4-16 una fracción histórica no autoriza dos copias',async()=>{
 const {c,writes}=fixture([{pid:'p',cantidad:0.123}]);c.prodData.p.unidad='Metro';
 c._kitComponentesActual.push({...c._kitComponentesActual[0]});await c.guardarKit();assert.equal(writes.length,0);
});
test('V4-16 producto retirado durante edición impide guardar el costo viejo',async()=>{
 const {c,writes}=fixture();delete c.prodData.p;await c.guardarKit();assert.equal(writes.length,0);
});
test('V4-16 cantidad cero antigua no se interpreta como una unidad',async()=>{
 const {c,writes}=fixture([{pid:'p',cantidad:0}]);await c.guardarKit();assert.equal(writes.length,0);
});
function permissionEditor(c){
 c.document.addEventListener=()=>{};
 c.PERMISOS_ROLES={admin:{bloqueados:[],acciones:{kits:{editar:true}}}};
 vm.runInContext(fs.readFileSync('js/modules/action-permissions.js','utf8').split('  function proteger(')[0]+'})();',c);
 load(c,['abrirNuevoKit','agregarComponenteKit']);
}
test('V4-16 alta verifica componente con acción existente y no autoriza al revocar',async()=>{
 const {c}=fixture();permissionEditor(c);
 assert.equal(c.tienePermiso('kits.crear'),false);assert.equal(c.tienePermiso('kits.editar'),true);
 c.abrirNuevoKit();
 let verified=0;c.document.getElementById('kit-selector-modal').style={display:'block'};
 c._svProductSelectionScope=(owner,allowed)=>()=>({allowed:allowed()});c._svVerifiedQuote=x=>x.cost;
 c.filtrarSelectorKit=()=>{};c.document.getElementById('kit-sel-buscar').focus=()=>{};
 c.verificarSeleccionProductoClasico=async options=>{
  if(!options.captureContext().allowed)return;
  verified++;options.onAdd({selection:{productKey:'p'},name:'P',code:'P',cost:21});
 };
 await c.agregarComponenteKit('p');assert.equal(verified,1);assert.equal(c._kitComponentesActual[0].costo,21);
 c.PERMISOS_ROLES.admin.acciones.kits.editar=false;
 await c.agregarComponenteKit('p');assert.equal(verified,1);
 const writes=[];c.fbPush=async()=>writes.push(1);c.fbRef=(_,key)=>key;c.document.getElementById('kit-nombre').value='Kit';
 await c.guardarKit();assert.equal(writes.length,0);
});
test('V4-16 alta simultánea conserva un envío y no cierra la ficha posterior',async()=>{
 const {c}=fixture();permissionEditor(c);c.abrirNuevoKit();c._kitComponentesActual.push({pid:'p',costo:8,cantidad:1});
 c.document.getElementById('kit-nombre').value='Kit';
 const wait=Promise.withResolvers(),writes=[];let returns=0;
 c.fbPush=(_,k)=>{writes.push(k);return wait.promise;};c.fbRef=(_,key)=>key;c.volverListaKits=()=>returns++;
 const a=c.guardarKit(),b=c.guardarKit();c.editarKit('k');wait.resolve();await Promise.all([a,b]);
 assert.equal(writes.length,1);assert.equal(returns,0);
});
test('V4-15 distingue costo explícito cero de costo desconocido',async()=>{
 const {c,state,writes}=fixture();c._cfgVmCostoActualArs=()=>0;
 c.editarKit('k');await c.guardarKit();assert.equal(writes.length,0);assert.equal(c.costoKitVigente(state.kits.k),null);
 c.prodData.p.compraARS=0;c.editarKit('k');await c.guardarKit();
 assert.equal(writes.length,1);assert.equal(state.kits.k.costoTotal,0);assert.equal(state.kits.k.precioVenta,0);
});
test('V4-16 no usa costo de otra fila al editar una referencia histórica por código',async()=>{
 const {c,state,writes}=fixture([{codigo:'P',cantidad:2}]);c.prodData.p.codigo='P';c.editarKit('k');
 const before=structuredClone(state);
 c.prodData={q:{fbKey:'q',codigo:'P',unidad:'Unidad'}};
 await c.guardarKit();assert.equal(writes.length,0);assert.deepEqual(state,before);
});
test('V4-16 alta de una sesión anterior no se envía desde otra base',async()=>{
 const {c}=fixture();permissionEditor(c);c.abrirNuevoKit();
 c._kitComponentesActual.push({pid:'p',cantidad:1,costo:8});
 c.document.getElementById('kit-nombre').value='Nuevo';
 c.fbDB={};let calls=0;c.fbPush=async()=>calls++;c.fbRef=(_,key)=>key;
 await c.guardarKit();assert.equal(calls,0);
});
for(const code of ['IGUAL',undefined])test('V4-15 distingue dos SKU con código '+(code||'ausente')+' y evita repetir el mismo SKU',async()=>{
 const {c}=fixture();permissionEditor(c);load(c,['filtrarSelectorKit']);c.abrirNuevoKit();
 c.prodData.p.codigo=code;c.prodData.q={fbKey:'q',codigo:code,unidad:'Unidad'};
 c.SVDataReadiness={status:()=>({ready:true})};c.escapeHTML=String;
 c.document.getElementById('kit-selector-modal').style={display:'block'};
 c.document.getElementById('kit-sel-buscar').focus=()=>{};
 c._svProductSelectionScope=(_,allowed)=>()=>({allowed:allowed()});c._svVerifiedQuote=x=>x.cost;
 c.verificarSeleccionProductoClasico=async options=>{
  const productKey=options.candidate.productKey;
  options.onAdd({selection:{productKey},name:productKey,code,cost:productKey==='p'?21:15});
 };
 await c.agregarComponenteKit('p');
 const html=c.document.getElementById('kit-sel-lista').innerHTML;
 assert.ok(html.includes("agregarComponenteKit('q')"));assert.ok(!html.includes("agregarComponenteKit('p')"));
 await c.agregarComponenteKit('q');await c.agregarComponenteKit('q');
 assert.deepEqual(Array.from(c._kitComponentesActual,x=>[x.pid,x.costo]),[['p',21],['q',15]]);
});

test('V4-16 cambiar de base al leer el kit impide escribir y cerrar el editor nuevo',async()=>{
 const {c,writes,messages}=fixture(),get=c.fbGet;
 c.fbGet=async ref=>{const row=await get(ref);c.fbDB={};return row};
 await c.guardarKit();assert.equal(writes.length,0);assert.deepEqual(messages,[]);
});
