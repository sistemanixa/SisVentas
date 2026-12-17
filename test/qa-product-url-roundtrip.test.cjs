'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {loadProductCostContext}=require('./helpers/product-cost-app-functions.cjs');
const A='https://example.invalid/producto/a',B='https://example.invalid/producto/b';
const rows=[{nombre:'A',proveedorKey:'a',precio:16450,url:A},{nombre:'B',proveedorKey:'b',precio:19740,monedaOriginal:'USD',precioOriginal:12,url:B}];
const manual={nombre:'Manual',proveedorKey:'referencia-de-valor',precio:16450,url:''};
function seed(local=false){
 return {fbKey:'p',codigo:'P-100',nombre:'Sintético',unidad:'Unidad',iva:21,compra:16450,precioGremio:16450,venta:22207.5,margenDeseado:35,codWeb:local?'':A,proveedores:local?[manual]:rows};
}
function open(record){
 const fields={},noop=()=>{},saved=[];
 const el=id=>fields[id]??={id,value:'',style:{},dataset:{moneyInit:'1'},checked:false,classList:{toggle:noop,add:noop,remove:noop},replaceChildren:noop,add:noop,reportValidity:()=>true,setCustomValidity:noop};
 const c={URL,URLSearchParams,Option:function(){},setTimeout:noop,getComputedStyle:()=>({display:'none'}),document:{getElementById:el,querySelector:()=>null},
  TIPO_CAMBIO_CONFIG:{oficial:1645},_proveedoresEnFicha:false,_cotizacionProductoActiva:null,prodImagenArchivoTemp:null,prodImagenUrlActual:'',
  prodData:[structuredClone(record)],proveedoresData:[...rows,manual].map(p=>({fbKey:p.proveedorKey,nombre:p.nombre,activo:true})),
  obtenerMarcasProductosSistema:()=>[],productosNavegacionEditor:()=>[],stockOperativoProducto:()=>({known:false}),
  notify:m=>{throw Error(m);},fbGuardarProducto:async(data,old)=>{a.deepEqual(JSON.parse(JSON.stringify(old)),record);saved.push(JSON.parse(JSON.stringify(data)));return true;}};
 for(const n of 'restaurarBotonGuardarProducto guardarScrollListaProductos cancelarCotizacionProductoEditor _hide _block _set actualizarStatProductoActual quitarImagenProducto renderTablaProveedoresProducto actualizarPresentacionProducto mostrarVariacionPrecioPendienteEnEditor firmaNavegacionEditorProducto cerrarFormProducto _refrescarMoneyVisual'.split(' '))c[n]=noop;
 loadProductCostContext(c,'abrirFormProducto guardarProducto precioVentaCanonicoProducto alicuotaIvaProducto cambiarMonedaProducto mostrarPrecioCalculadoProducto completarReferenciaProveedorProducto recalcularCompraDesdeProveedores calcPrecioDesdeGremio calcMargen asegurarMargenProductoDefaultEnForm normalizarUrlProveedorProducto factorIvaProveedorProducto costoEnvioProveedorProducto proveedorProductoEsFavorito urlFavoritaProducto sincronizarUrlGeneralProveedorProducto metrosPorPresentacionFormulario _pfValorVisualDesdeARS costoUnitarioProveedorProducto costoRealProveedorProducto metrosPorPresentacionProducto precioVentaDesdeCostoUnitarioProducto _pfTipoCambioVisual detectarVentaArsDuplicadaPorDolar getMontoRaw _setMontoInput'.split(' '));
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/product-url-import.js'),'utf8'),c);
 c.abrirFormProducto('p');
 const view=()=>[c.getMontoRaw(el('pf-compra')),c.getMontoRaw(el('pf-precio-gremio')),c.getMontoRaw(el('pf-venta')),el('pf-venta-iva').value];
 return {view,async save(url){
  if(url){el('pf-cod-web').value=url;el('pf-cod-web').oninput();c.sugerirProveedorFicha();}
  el('pf-margen-deseado').value='40';c.calcPrecioDesdeGremio();
  const preview=view();await c.guardarProducto();a.equal(saved.length,1);
  return {preview,data:saved[0]};
 }};
}
for(const [name,local,targets] of [['A-B-A',false,[B,A]],['manual sin URL',true,['']],['sin proveedores ni URL','none',['']]])test('Producto '+name,async t=>{
 let record=seed(local);if(local==='none')record.proveedores=[];
 for(const url of targets){
  const {preview,data}=await open(record).save(url);
  const reload=open(data).view();
  t.diagnostic(JSON.stringify({url,preview,persisted:[data.compra,data.precioGremio,data.venta],reload}));
  record=data;
  await t.test(url||'manual',()=>{
  const expected=url===B?[19740,19740,27636,'$33.440']:[16450,16450,23030,'$27.866'];
  a.deepEqual(reload,expected);
  a.deepEqual([data.compra,data.precioGremio,data.venta],expected.slice(0,3));
  a.deepEqual([data.compraARS,data.ventaARS,data.tcGuardado],[expected[0],expected[2],1645]);
  a.deepEqual(preview,expected);
  a.equal(data.codWeb,url);a.equal(data.margenDeseado,40);
  if(!local){
   a.equal(data.proveedorUrl,url);a.equal(data.proveedor,url===B?'B':'A');
   a.deepEqual(data.proveedores.map(p=>[p.url,p.precio]),[[A,16450],[B,19740]]);
   a.equal(data.proveedores[1].precioOriginal,12);a.equal(data.proveedores[1].monedaOriginal,'USD');
  }else if(local==='none')a.equal(data.proveedores.length,0);else a.equal(data.proveedores[0].url,'');
  });
 }
});
