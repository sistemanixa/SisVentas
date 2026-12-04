'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Model=require('../cotizador/purchase-scalar-manifest');
const rows=()=>[{path:'sisventas/ventas/sale/costoTotal',present:true,value:12.34},{path:'sisventas/ordenes/order/recepcionPendiente',present:false}];
test('finite scalar manifest preserves zero, cents, false and explicit deletion',()=>{
  const value=rows().concat([{path:'sisventas/ordenes/order/completa',present:true,value:false},{path:'sisventas/ordenes/order/diferencia',present:true,value:0}]);
  assert.equal(Model.assertExact(value,Model.patch(value)),true);
  assert.equal(Model.patch(value)['sisventas/ventas/sale/costoTotal'],12.34);
});
test('a subset or extra target never matches an approved manifest',()=>{
  const value=rows(),full=Model.patch(value);
  delete full[value[1].path];assert.throws(()=>Model.assertExact(value,full));
  assert.throws(()=>Model.assertExact(value,{...Model.patch(value),'sisventas/ventas/sale/total':2}));
});
test('rejects objects, missing values, overlapping paths and unsafe coordinates',()=>{
  for(const invalid of [[],[{path:'sisventas/ventas/sale',present:true,value:1}],[{...rows()[0],value:{}}],[{...rows()[0],value:NaN}],[{path:rows()[0].path,present:true}],[{...rows()[0],path:'sisventas/ventas/__proto__/x'}],rows().concat(rows()[0]),rows().concat({path:rows()[1].path+'/id',present:true,value:'x'}),[{path:'sv_purchase_approvals/op/value',present:true,value:1}]])assert.throws(()=>Model.patch(invalid));
});
test('deletion cannot be replaced with false or an omitted field',()=>{
  const value=rows(),full=Model.patch(value);full[value[1].path]=false;
  assert.throws(()=>Model.assertExact(value,full));
});
