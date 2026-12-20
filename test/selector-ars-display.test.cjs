'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/restored-picker-fixture.cjs');
const {load}=require('./helpers/app-functions.cjs');
for(const kind of ['sale','budget']){
  for(const [ars,prior,expected] of [[187.25,false,'187,25'],[187.05,false,'187,05'],[1234.5,false,'1.234,5'],[187,true,'187']]){
    test(kind+' presenta '+expected+' sin modificar precio ni costo',async()=>{
      const f=fixture(),r=f.row(kind);
      load(f.c,['_setMontoInput','getMontoRaw','_formatMontoVisual','_refrescarMoneyVisual']);
      f.c.precioVentaCanonicoProducto=()=>({precioARS:ars});
      r.price.dataset.moneyInit='1';
      if(prior)r.price.dataset.tieneComa='1';
      f.open(r);await f.choose(r);
      assert.equal(r.price.value,expected);
      f.c._refrescarMoneyVisual(r.price);
      assert.equal(r.price.value,expected);
      assert.equal(f.c.getMontoRaw(r.price),ars);
      assert.equal(r.price.dataset.raw,String(ars));
      assert.equal(JSON.parse(r.tr.dataset.itemComercial).costoUnitarioCompra,40);
      assert.equal(f.calls.length,0);
    });
  }
}
