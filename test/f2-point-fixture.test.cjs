'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
test('F2 point receipt and annul conserve the preseeded F4 group',async t=>{
 let calls=0;
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup,storeFactory(file,base){calls++;return Store.open(file,base);}});
 const group='sisventas/clientes_unificados/demoSites',prior=x.db.point(group);
 a.ok(prior);a.equal(x.db.count(),3);
 const r=await x.receive();a.equal(r.decisionRevision,4);
 a.equal(x.db.point('sisventas/ventas/s/costoTotal'),44);
 const b=await x.annul();a.equal(b.decisionRevision,5);
 a.equal(x.db.point('sisventas/ventas/s/costoTotal'),40);
 a.deepEqual(x.db.point(group),prior);
 a.deepEqual(x.recover('receipt'),r);a.deepEqual(x.recover('annul'),b);
 a.equal(x.db.count(),5);a.ok(calls>=6);
});
test('a new pending purchase vetoes the signed absence without erasing the other operation',async t=>{
 let x,conflict;
 x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup,beforeApply(){
  x.db.mutate('sv_purchase_pending/rival',{active:true});
  conflict=x.db.load();
 }});
 await a.rejects(x.receive(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.ok(conflict);a.deepEqual(x.db.load(),conflict);a.equal(x.db.count(),3);
 a.equal(x.recover('receipt'),null);
});
