const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const source = fs.readFileSync('js/modules/purchase-orders.js', 'utf8');

test('la grilla y cabecera muestran el proveedor final conciliado', () => {
  assert.match(source, /function orderProviderSummary\(order\)/);
  assert.match(source, /item\.proveedorFinal/);
  assert.match(source, /return 'Varios proveedores'/);
  assert.match(source, /esc\(orderProviderSummary\(o\)\)/);
  assert.match(source, /esc\(orderProviderSummary\(order\)\)/);
});

const fixture = require('./helpers/ordenes-recepcion-fixture.cjs');
const readModel = require('../js/core/operational-read-model');

test('guardar recepción o conciliación persiste el resumen final', async () => {
  const {plan,lines,records}=fixture();
  const received=await plan('receipt',{lines});
  const orderPath='sisventas/ordenes/order';
  const byPath={...records,...Object.fromEntries(received.records.map(row=>[row.path,row.after]))};
  const reconciled=await plan('order-reconcile',{changes:[
    {index:0,unitCost:14,provider:'Proveedor conciliado',providerKey:'reconciled'}
  ]},byPath);
  for(const [result,name,key] of [
    [received,'Proveedor real','received'],
    [reconciled,'Proveedor conciliado','reconciled']
  ]){
    const order=result.records.find(r=>r.path===orderPath).after;
    assert.equal(order.items[0].proveedorFinalKey,key);
    assert.equal(order.proveedorFinalResumen,name);
    assert.equal(readModel.summary('ordenes',order).proveedorFinalResumen,name);
    assert.ok(result.targets.some(target=>target.path===orderPath+'/proveedorFinalResumen'&&target.value===name));
  }
});
