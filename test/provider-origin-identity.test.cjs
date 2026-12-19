'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {load}=require('./helpers/app-functions.cjs');
const local={fbKey:'dom',nombre:'Uno',pais:'Argentina'};
const foreign={fbKey:'ext',nombre:' UNO ',pais:'Paraguay'};
function origin(rows,pv){
 const c={proveedoresData:rows,tienePermiso:()=>false};c.window=c;
 load(c,['origenProveedorProducto','proveedorVisibleEnProducto']);
 return {visible:c.proveedorVisibleEnProducto(pv),...c.origenProveedorProducto(pv)};
}
test('Exact keys take priority and an unknown key never falls back to a name',()=>{
 a.equal(origin([local,foreign],{proveedorKey:'ext',pais:'Argentina'}).visible,false);
 a.equal(origin([foreign,local],{proveedorFbKey:'dom',pais:'Paraguay'}).visible,true);
 a.equal(origin([foreign],{proveedorKey:'missing',nombre:'uno',pais:'Argentina'}).visible,true);
});
test('Unique nonempty normalized name matches without a key',()=>{
 a.equal(origin([null,foreign],{nombre:' unO '}).visible,false);
 a.equal(origin([local],{nombre:' UNO ',pais:'Paraguay'}).visible,true);
});
test('Empty identity cannot borrow origin from an unrelated master',()=>{
 for(const nombre of [undefined,'','  ']){
  const row={nombre,pais:'Argentina'};
  a.deepEqual(origin([{pais:'Paraguay'}],row),origin([],row));
  a.equal(origin([{pais:'Argentina'}],{nombre,pais:'Paraguay'}).visible,false);
 }
});
test('Ambiguous names or duplicate keys never select the first master',()=>{
 for(const rows of [[local,foreign],[foreign,local],[local,{...foreign,fbKey:'dom'}]]){
  const ambiguous=origin(rows,rows[0].fbKey===rows[1].fbKey?{proveedorKey:'dom'}:{nombre:'Uno'});
  a.equal(ambiguous.visible,false);
  a.equal(ambiguous.etiqueta,'Origen por verificar');
 }
});
test('Local reference stays independent of masters',()=>{
 a.equal(origin([foreign],{proveedorKey:'referencia-de-valor',nombre:'uno'}).visible,true);
});
