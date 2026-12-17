'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('node:fs').readFileSync(require.resolve('../js/modules/purchase-orders.js'),'utf8');
const start=src.indexOf('  function receiptAmounts('),end=src.indexOf('\n  }',start);
assert.ok(start>=0&&end>start);
const render=vm.runInNewContext(src.slice(start,end+4)+';receiptAmounts',{money:n=>'$'+n});
test('Compra: separar importe de orden y costo real, sin alterar el documento',()=>{
 const order=Object.freeze({total:40,totalRealRecibido:44});
 assert.match(render(order),/Importe de la orden: \$40.*Total recibido a costo real: <strong>\$44/);
 assert.match(render({...order,totalRealRecibido:22}),/real: <strong>\$22/);
 assert.match(render({...order,estado:'cancelada'}),/Recepción histórica: <strong>\$44/);
});
test('Compra: preservar cero, no inventar importes ni interpolar texto libre',()=>{
 assert.match(render({total:0,monto:40,totalRealRecibido:0}),/orden: \$0.*real: <strong>\$0/);
 assert.equal(render({monto:'40'}),'<strong>Importe de la orden: $40</strong>');
 assert.doesNotMatch(render({totalRealRecibido:'<img>'}),/img|\$0/);
});
