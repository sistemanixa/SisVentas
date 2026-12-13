'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./helpers/commercial-ownership-fixtures.cjs');
test('V4-04 reasignación conserva un pago y costo ingresados después de abrir la ficha; rechaza dueño viejo',async()=>{
 const f=fixture(),actor=await f.auth('admin'),ref=f.db.ref.bind(f.db);
 const sale=f.db.root.sisventas.ventas.one;
 Object.assign(sale,{pagos:[{id:'p1',monto:20.15}],saldo:79.85,comisionTotal:8.27,items:[{cod:'P',qty:2,costoUnitarioCompra:7.13}]});
 const original=structuredClone(sale);let injected=false;
 // Inject the other operator at the real transaction boundary, after initial reads.
 f.db.ref=p=>{const r=ref(p);if(p!=='sisventas/ventas/one')return r;const transaction=r.transaction.bind(r);r.transaction=async fn=>{
  if(!injected){injected=true;await transaction(current=>({...current,pagos:[...current.pagos,{id:'p2',monto:10.05}],saldo:69.8,revision:2}));}
  return transaction(fn);
 };return r;};
 const result=await f.api.assign(actor,{id:'one',uid:'b',revision:0,owner:''});
 assert.ok(injected);assert.equal(result.record.responsableUid,'b');assert.equal(result.record.saldo,69.8);assert.equal(result.record.revision,2);
 assert.deepEqual(result.record.pagos,[...original.pagos,{id:'p2',monto:10.05}]);
 for(const key of ['total','items','comisionTotal','creadaPor','fecha','ts','empleado'])assert.deepEqual(result.record[key],original[key],key);
 const after=structuredClone(f.db.root.sisventas.ventas.one);
 await assert.rejects(f.api.assign(actor,{id:'one',uid:'a',revision:0,owner:''}),e=>e.statusCode===409);
 assert.deepEqual(f.db.root.sisventas.ventas.one,after);
});
