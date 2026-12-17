'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function editor(){
 const rows=['A','B'].map((nombre,i)=>({nombre,proveedorKey:nombre,url:'https://example.invalid/p/'+nombre,precio:i?12*1645:16450,...(i?{precioUsdReferencia:12,dolarUsado:1645}:{})}));
 const fields={};for(const [key,value] of Object.entries({'cod-web':rows[0].url,'importar-proveedor':'A',compra:16450,'precio-gremio':16450,venta:22207.5,'venta-iva':'',iva:21,'margen-deseado':35,moneda:'ARS'}))fields['pf-'+key]={value,style:{},setCustomValidity(){}};
 const marks=[];
 const c=vm.createContext({URL,document:{getElementById:k=>fields[k]},prodProveedoresActuales:rows,
 proveedoresData:rows.map(({nombre})=>({nombre,fbKey:nombre})),_pfMonedaVisualActual:'ARS',
 getMontoRaw:e=>Number(e.value),_setMontoInput:(e,v)=>e.value=v,obtenerDolarReferenciaProducto:()=>({valor:1645}),
 metrosPorPresentacionFormulario:()=>1,actualizarPresentacionProducto(){},renderTablaProveedoresProducto(){marks.push(rows.filter(p=>c.proveedorProductoEsFavorito(p)).map(p=>p.nombre));}});
 c.window=c;
 require('./helpers/app-functions.cjs').load(c,['urlFavoritaProducto','proveedorProductoEsFavorito','factorIvaProveedorProducto','costoEnvioProveedorProducto','_pfValorVisualDesdeARS','asegurarMargenProductoDefaultEnForm','calcPrecioDesdeGremio','calcMargen','alicuotaIvaProducto','recalcularCompraDesdeProveedores']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/modules/product-url-import'),'utf8'),c);
 c.sugerirProveedorFicha(false);
 return {c,rows,marks,fields,url(v){fields['pf-cod-web'].value=v;c.sugerirProveedorFicha({type:'input'});c.sugerirProveedorFicha();},margin(n){fields['pf-margen-deseado'].value=n;c.calcPrecioDesdeGremio();}};
}
test('URL A a B y regreso, sin editar precios ni duplicar el cambio al perder foco',()=>{
 const {rows,marks,fields,url,margin}=editor(),before=structuredClone(rows);
 a.equal(marks.length,0);url(rows[1].url);margin(40);
 a.equal(fields['pf-compra'].value,19740);a.equal(fields['pf-venta-iva'].value,'$33.440');
 url(rows[0].url);a.equal(fields['pf-compra'].value,16450);a.equal(fields['pf-venta-iva'].value,'$27.866');
 a.deepEqual(marks,[['B'],['A']]);a.deepEqual(rows,before);
});
test('sin URL conserva el costo manual y retira favorito',()=>{
 const {marks,fields,url,margin}=editor();fields['pf-precio-gremio'].value=500;
 url('');margin(40);a.equal(fields['pf-compra'].value,500);a.equal(fields['pf-venta'].value,700);a.deepEqual(marks,[[]]);
});
test('sin URL inicial y sin enlace coincidente no sustituye el importe manual',()=>{
 const {c,fields,rows,url,margin}=editor();
 fields['pf-cod-web'].value='';fields['pf-precio-gremio'].value=500;
 c.sugerirProveedorFicha(false);margin(40);
 a.equal(fields['pf-compra'].value,500);
 url('https://example.invalid/p/otro');a.equal(fields['pf-compra'].value,500);
 url(rows[1].url);a.equal(fields['pf-compra'].value,19740);
 a.equal(fields['pf-venta-iva'].value,'$33.440');
});
test('Venta → ficha → editor → ficha → Venta conserva filas y captura el favorito nuevo sólo al agregar',async()=>{
 const {c,rows,fields,url,margin}=editor(),timers=[],pages=['venta','productos'].map(name=>{
  const classes=new Set(name==='venta'?['active']:[]);
  return {id:'page-'+name,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)}};
 });
 const product={fbKey:'p',codigo:'P-1',nombre:'Prueba',compra:16450,venta:22207.5,unidad:'Unidad'};
 const noop=()=>{},opened=[];
 Object.assign(c,{prodData:[product],isAuthenticated:true,_svNavegandoAtras:false,_svHistorialPaginas:[],
  permisoModulo:id=>['venta','productos'].includes(id),_svGuardarHistorialPaginas:noop,_svCerrarUITransitoriaAlNavegar:noop,
  sidebarDesktopActivo:()=>true,_svPrepararVistaModulo:noop,_svProgramarDescargaVista:noop,location:{hash:'#venta'},_svActualizarRuta:noop,
  svActualizarLecturasPorAccion:noop,titles:{},svActualizarMasUsados:noop,setTimeout:fn=>timers.push(fn),notify:a.fail,
  _proveedoresEnFicha:null,_prodRevisionRetorno:null,_prodDetalleOrigen:'lista',_prodDetalleOrigenAntesForm:'lista',
  _cotizacionProductoActiva:false,cancelarCotizacionProductoEditor:noop,_svReturnManualProductEditor:()=>false,
  _hide:noop,verProducto:id=>opened.push(id),iniciarNuevaVenta:a.fail,addRow:a.fail,
  SVSaleCosts:require('../js/core/sale-costs.v1'),_ventaMonedaActual:'ARS',productPointsVenta:new Map([['p',product]]),
  esProductoManoDeObra:()=>false,obtenerCostoUnitarioVenta:a.fail});
 Object.assign(c.document,{getElementById:id=>fields[id]||pages.find(p=>p.id===id),
  querySelector:s=>s==='.page.active'?pages.find(p=>p.classList.contains('active')):null,
  querySelectorAll:s=>s==='.page'?pages:[]});
 require('./helpers/app-functions.cjs').load(c,['navegarAProductoDesdeFila','navegarAProducto','svNavegarDirecto','showPage','cerrarFormProducto','cerrarDetalleProducto','_svDatosItemFila','_svCostoGuardadoItem','_pptoItemConCostoCatalogo','_redondearPrecioActual']);
 const source=require('./helpers/active-app').readActiveApp().source;
 const start=source.indexOf('items: filas.map(function(tr, itemIndex) {',source.indexOf('function confirmarVenta('));
 a.ok(start>0);const end=source.indexOf('\n    }),',start);a.ok(end>start);
 const extract=vm.runInContext('(filas)=>'+source.slice(start+7,end+7),c);
 function row(qty,disc){
  const saved=c._pptoItemConCostoCatalogo({cod:'P-1',qty,productoFbKey:'p'},product);
  const inputs={'.prod-sel-cod':{textContent:'P-1'},'.qty':{value:qty},'.price':{value:product.venta,dataset:{}},'.disc':{value:disc}};
  return {dataset:{productoFbKey:'p',itemComercial:JSON.stringify(saved)},querySelector:s=>inputs[s]};
 }
 for(const [key,value] of Object.entries({codigo:'P-1',nombre:'Prueba',descripcion:'',categoria:'Demo','es-mano-obra':'','stock-min':'1',estado:'Activo','imagen-url':''}))fields['pf-'+key]={value};
 let writes=0;
 Object.assign(c,{prodImagenArchivoTemp:null,prodImagenUrlActual:null,_productoEditorBase:structuredClone(product),
  svFechaLocalISO:()=> '2026-12-17',fbGuardarProducto:async datos=>{writes++;Object.assign(product,structuredClone(datos));return true;}});
 require('./helpers/app-functions.cjs').load(c,['guardarProducto','normalizarUrlProveedorProducto','sincronizarUrlGeneralProveedorProducto','completarReferenciaProveedorProducto','restaurarBotonGuardarProducto','precioGremioARSDesdeProducto','costoUnitarioProveedorProducto','costoRealProveedorProducto','metrosPorPresentacionProducto']);
 Object.assign(product,{proveedores:structuredClone(rows),codWeb:rows[0].url});
 const list=[row(2,10),row(1,0)],before=JSON.stringify(extract(list));
 c.navegarAProductoDesdeFila(null,{closest:()=>list[0]});a.deepEqual(opened,['p']);
 c._prodVistaOrigen='detalle';c.editingProdId='p';url(rows[1].url);margin(40);
 await c.guardarProducto();
 a.equal(writes,1);a.equal(product.proveedor,'B');a.equal(product.compra,19740);a.equal(product.venta,27636);
 a.deepEqual(opened,['p','p']);c.cerrarDetalleProducto();
 timers.forEach(fn=>fn());a.equal(c.document.querySelector('.page.active').id,'page-venta');
 a.equal(c._preservarFormularioVentaAlVolverProducto,false);a.equal(c._prodNavegacionRetorno,null);
 a.equal(JSON.stringify(extract(list)),before);
 list.push(row(1,0));
 a.deepEqual(Array.from(extract(list),i=>[i.qty,i.disc,i.punit,i.costoUnitarioCompra,i.costoTotalCompra]),
  [[2,10,22207.5,16450,32900],[1,0,22207.5,16450,16450],[1,0,27636,19740,19740]]);
});
