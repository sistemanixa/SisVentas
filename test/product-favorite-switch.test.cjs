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
