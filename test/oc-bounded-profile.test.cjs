'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
test('bounded F2 planner observes absent points, active indexes and exact targets',async t=>{
 const events=[];let instance=0;
 function storeFactory(file,base){
  const store=Store.open(file,base),n=instance++;
  function wrap(v,phase){
   return {...v,hasPending(){
    const value=v.hasPending();
    events.push({n,phase,path:'sv_purchase_pending',bytes:Buffer.byteLength(JSON.stringify(value)),absent:value===false});
    return value;
   },read(path){
    a.notEqual(path,'sv_purchase_pending');
    const result=v.read(path);
    events.push({n,phase,path,bytes:Buffer.byteLength(JSON.stringify(result)),absent:result===null});
    return result;
   }};
  }
  return {...store,snapshot:()=>wrap(store.snapshot(),'read'),atomic:fn=>store.atomic(v=>fn(wrap(v,'commit')))};
 }
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup,storeFactory});
 for(const domain of ['ventas','ordenes','productos','pagos'])x.db.mutate('sisventas/'+domain+'/foreign',{memo:'z'.repeat(80000)});
 for(const method of ['receive','annul']){
  const start=events.length,first=instance;
  await x[method]();
  const calls=events.slice(start),plan=calls.filter(e=>e.n===first);
  a.ok(plan.some(e=>e.path==='sisventas/ventas/s'));
  a.ok(plan.some(e=>e.path==='sisventas/ordenes/'+x.orderKey));
  a.ok(plan.some(e=>e.path==='sv_client_history/v1/state'));
  a.ok(plan.some(e=>e.path==='sv_sale_financial_dependencies/v1/coverage'));
  a.ok(plan.some(e=>e.path==='sv_purchase_pending'&&e.absent));
  a.ok(calls.some(e=>e.phase==='commit'&&e.path==='sv_purchase_pending'&&e.absent));
  for(const e of calls){
   a.doesNotMatch(e.path,/^sisventas(?:\/[a-z_]+)?$|^sv_(client_history|sale_financial_dependencies)\/v1$|\/foreign/);
   if(!e.path.startsWith('_local_oc/'))a.ok(e.bytes<80000,e.path);
  }
  const stats=rows=>({calls:rows.length,bytes:rows.reduce((n,e)=>n+e.bytes,0)});
  const commits=calls.filter(e=>e.phase==='commit');
  const recovery=calls.filter(e=>e.n!==first&&e.phase!=='commit');
  const boundary=calls.findIndex(e=>e.phase==='commit');
  const planning=calls.slice(0,boundary).filter(e=>e.n===first);
  a.equal(planning.length,new Set(planning.map(e=>e.path)).size);
  const readback=calls.slice(boundary).filter(e=>e.n===first);
  a.ok(readback.some(e=>e.path.startsWith('sv_labor_receipts/')));
  t.diagnostic(JSON.stringify({method,planning:stats(planning),commit:stats(commits),readback:stats(readback),recovery:stats(recovery),total:stats(calls)}));
 }
});
for(const failure of ['undefined','error'])test('planner blocks failed negative read '+failure,async t=>{
 let hit=false;
 const x=await fixture(t,{storeFactory(file,base){
  const store=Store.open(file,base);
  return {...store,snapshot(){
   const v=store.snapshot();
   return {...v,hasPending(){
    hit=true;if(failure==='error')throw Error('interrupted');
    return undefined;
   },read(p){
    if(p==='sv_purchase_pending'){
     hit=true;if(failure==='error')throw Error('interrupted');
     return undefined;
    }
    return v.read(p);
   }};
  }};
 }});
 const before=x.db.load();
 await a.rejects(x.receive());
 a.ok(hit);a.deepEqual(x.db.load(),before);a.equal(x.db.count(),3);
});
