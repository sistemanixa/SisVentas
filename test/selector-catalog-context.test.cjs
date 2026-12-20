'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/restored-picker-fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
for(const kind of ['sale','budget']){
  for(const change of ['catalogo','fila','precio','favorito','sesion']){
    test(kind+' rechaza elección obsoleta por '+change,()=>{
      const f=fixture(),c=f.c,r=f.row(kind),p=c.prodData.P;
      load(c,['svCapturarContextoOperacion']);p.codWeb='https://a.invalid/';const item=f.open(r);
      if(change==='catalogo')c.prodData={P:{...p,compraARS:91}};
      if(change==='fila')c.prodData.P={...p,compraARS:91};
      if(change==='precio')c.precioVentaCanonicoProducto=()=>({precioARS:222});
      if(change==='favorito')p.codWeb='https://b.invalid/';
      if(change==='sesion')c.fbAuth.currentUser={...c.fbAuth.currentUser};
      c._selProdGlobal(item);
      assert.equal(r.price.value,'0');assert.equal(r.tr.dataset.itemComercial,undefined);
      assert.equal(f.calls.length,0);
    });
  }
  test(kind+' sin clave histórica conserva código único con nombre repetido y costo del favorito',()=>{
    const f=fixture(),c=f.c,r=f.row(kind),p=c.prodData.P;
    delete p.fbKey;r.tr.dataset.productoFbKey='anterior';
    p.codWeb='https://b.invalid/';
    p.proveedores=['a','b'].map((id,i)=>({url:'https://'+id+'.invalid/',costoRealArs:i?19740:16450}));
    c.prodData.Q={...p,fbKey:'Q',codigo:'OTRO'};
    c.URL=URL;
    load(c,['precioGremioARSDesdeProducto','proveedorProductoEsFavorito','urlFavoritaProducto','costoUnitarioProveedorProducto','costoRealProveedorProducto','metrosPorPresentacionProducto']);
    f.open(r);
    const item=f.document.getElementById('prod-drop-list').querySelector('.prod-drop-item');
    c._selProdGlobal(item);
    assert.equal(r.price.value,'139');
    const saved=JSON.parse(r.tr.dataset.itemComercial);
    assert.equal(saved.cod,'P-1');assert.equal(saved.costoUnitarioCompra,19740);assert.equal(saved.costoTotalCompra,39480);
    assert.ok(!saved.pid);assert.equal(r.tr.dataset.productoFbKey,undefined);assert.equal(f.calls.length,0);
  });
}
