'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
test('one signed backup per successful command, fresh proof on every later recovery',async t=>{
 const events=[];
 function storeFactory(file,base){
  const store=Store.open(file,base);
  function wrap(view,phase){
   return {...view,hasPending(){
    const v=view.hasPending();
    events.push({phase,path:'sv_purchase_pending',bytes:Buffer.byteLength(JSON.stringify(v)),backup:false});
    return v;
   },read(path){
    const v=view.read(path);
    events.push({phase,path,bytes:Buffer.byteLength(JSON.stringify(v)),backup:path.startsWith('_local_oc/backups/')&&v!==null});
    return v;
   }};
  }
  return {...store,snapshot:()=>wrap(store.snapshot(),'read'),atomic:fn=>store.atomic(tx=>fn(wrap(tx,'commit')))};
 }
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup,storeFactory});
 const calls=[],answers={};
 for(const [method,purpose] of [['receive','receipt'],['annul','annul']]){
  const start=events.length;
  answers[purpose]=await x[method]();
  const rows=events.slice(start),backups=rows.filter(e=>e.backup);
  calls.push(backups.length);
  a.ok(rows.some(e=>e.phase==='commit'&&e.path==='sisventas/ventas/s'));
  a.ok(rows.some(e=>e.phase==='commit'&&e.path==='sv_purchase_pending'));
  a.ok(rows.some(e=>e.path==='sv_access_resets/u'));
  t.diagnostic(JSON.stringify({method,calls:rows.length,bytes:rows.reduce((s,e)=>s+e.bytes,0),
   backups:backups.length,backupBytes:backups.reduce((s,e)=>s+e.bytes,0)}));
 }
 const before=x.db.load();
 for(const purpose of ['receipt','annul']){
  const start=events.length;
  a.deepEqual(x.recover(purpose),answers[purpose]);
  const fresh=events.slice(start);
  a.equal(fresh.filter(e=>e.backup).length,1);
  a.ok(fresh.some(e=>e.path==='sv_chat_roles/u'));
  a.ok(fresh.some(e=>e.path.startsWith('sv_labor_receipts/')));
 }
 a.deepEqual(x.db.load(),before);
 x.db.mutate('sv_chat_roles/u/activo',false);
 a.throws(()=>x.recover('receipt'),/authority/);
 await a.rejects(x.annul(),/authority/);
 a.equal(x.db.count(),5);
 a.deepEqual(calls,[1,1]);
});
