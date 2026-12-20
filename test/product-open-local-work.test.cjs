'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=require('./helpers/active-app').readActiveApp().source;
const products=Object.fromEntries(Array.from({length:12},(_,i)=>['p'+i,{fbKey:'p'+i,codigo:'P'+i,nombre:'Cámara exterior '+i,descripcion:'Conexión',categoria:'Seguridad',proveedores:[{nombre:'Alfa'}]}]));
const list={},view={},stats={},cost={fold:0,stock:0,catalog:0},none=()=>{};
const c={document:{getElementById:k=>k==='prod-drop-list'?list:k.startsWith('stat-')?stats[k]??={}:null},prodData:products,ventasList:[],_prodBusquedaListaCache:new WeakMap(),_svManualClassicContext:null,_proveedoresEnFicha:null,svCapturarContextoOperacion:none,escapeHTML:String,stockOperativoProducto:p=>{cost.stock++;return {general:5}},precioGremioARSDesdeProducto:()=>9,precioVentaCanonicoProducto:()=>({precioARS:12}),estadoVigenciaPrecioProducto:()=>({vigente:true}),imagenProductoItemHTML:()=>'',guardarScrollListaProductos:none,_hide:none,_block:none,_set:(k,v)=>view[k]=v};
c.window=c;c.addEventListener=none;vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../js/core/smart-search.v1.js'),'utf8'),c);
const smart=c.SVSmartSearch;c.SVSmartSearch={fold:x=>{cost.fold++;return smart.fold(x)}};
c.count=()=>cost.catalog++;vm.runInContext('const values=Object.values;Object.values=o=>{if(o===prodData)count();return values(o)}',c);
for(const name of ['_prodTextosBusqueda','_prodNormalizarBusqueda','_prodTextosBusquedaNormalizados','_prodCoincideBusqueda','productoEstaActivo','_renderDropGlobal','calcularMetricasProducto','actualizarStatProductoActual','verProducto']){
 const start=source.indexOf('function '+name+'(');assert.ok(start>=0);
 vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),c);
}

require('node:test').test('Selector por campo y ficha comparten sólo el trabajo local vigente',()=>{
 c._renderDropGlobal('camara 11');
 assert.match(list.innerHTML,/P11/);
 assert.equal(cost.fold,25);
 assert.equal(c._prodCoincideBusqueda(products.p11,'conexion','descripcion'),true);
 assert.equal(c._prodCoincideBusqueda(products.p11,'conexion','principales'),false);
 assert.equal(c._prodCoincideBusqueda(products.p11,'alfa','proveedor'),true);
 cost.stock=cost.catalog=0;
 c.verProducto('p11','lista');
 assert.equal(view['pd-codigo-lbl'],'P11');
 assert.equal(view['pd-stock'],5);
 assert.equal(cost.stock,1);
 assert.equal(cost.catalog,1);
 c.prodData={p11:{...products.p11,nombre:'Reemplazo'}};
 c.stockOperativoProducto=()=>({general:null});
 c.verProducto('p11','lista');
 assert.equal(view['pd-nombre'],'Reemplazo');
 assert.equal(view['pd-stock'],'—');
});
