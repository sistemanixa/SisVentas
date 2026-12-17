const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const src=fs.readFileSync('js/modules/catalog-cart-review.js','utf8');
function setup(allowed=true){
 const saved=[],currentUserUid='uid',currentRole='tecnico';
 const c={currentUser:'Tecnico',currentUserUid,currentRole, currentUserEmail:'',saved,
  document:require('./helpers/exterior-tabs-dom.cjs').createDocument(),
  fbAuth:{currentUser:{uid:currentUserUid}},fbDB:{},PERMISOS_ROLES:{[currentRole]:{indiceRevision:1}},
  tienePermiso:p=>allowed&&p==='catalogo.solicitarPresupuesto',
  catalogoCarrito:new Map([['p',2]]),productosVisiblesCatalogo:()=>[{fbKey:'p',codigo:'P',nombre:'Producto'}],
  precioVentaCanonicoProducto:()=>({precioARS:100}),reservarSiguientePptoId:async()=>'PP-test',
  fbGuardarPresupuesto:async p=>{saved.push(p);},renderCarritoCatalogo:()=>{},notify:()=>{}};
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion','alicuotaIvaProducto','_redondearPrecioActual','resumenCarritoCatalogo']);
 vm.runInContext(src,c);
 return c;
}
test('técnico solicita revisión sin aprobar ni convertir y conserva autor y cantidades',async()=>{const c=setup();const p=await c.window.enviarSeleccionCatalogoRevision('Cliente','Instalación');assert.equal(p.estado,'revision');assert.equal(p.requiereAprobacion,true);assert.equal(p.empleadoUid,'uid');assert.equal(p.items[0].qty,2);assert.equal(p.total,242);assert.equal(c.catalogoCarrito.size,0);assert.equal(c.saved.length,1);});
test('sin permiso no guarda y error conserva la selección',async()=>{const c=setup(false);await assert.rejects(c.window.enviarSeleccionCatalogoRevision(),/permiso/);assert.equal(c.saved.length,0);const d=setup();d.fbGuardarPresupuesto=async()=>{throw Error('sin conexión');};await assert.rejects(d.window.enviarSeleccionCatalogoRevision(),/conexión/);assert.equal(d.catalogoCarrito.size,1);assert.equal(d.window._catalogoEnviandoRevision,false);});
