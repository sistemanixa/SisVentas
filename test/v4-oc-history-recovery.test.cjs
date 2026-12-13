'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const Recovery=require('../cotizador/purchase-receipt-projection-recovery-v4');
const H=require('../cotizador/client-history-model');
test('linked receipt history equals canonical rebuild after recovery',{timeout:8000},async t=>{
 const f=await create({history:true,cleanStock:true,failProjection:true});
 t.after(()=>f.close());
 const done=f.receive().catch(e=>e);
 await Promise.race([f.reached,done.then(e=>{throw e;})]);
 const history=f.get(H.ROOT);
 a.ok(history.sources.ventas.s);
 const prepare=require('../cotizador/purchase-commercial-projections').prepare;
 const plan=read=>prepare({operationId:f.operationId,read});
 const baseline=await plan(f.get);
 a.ok(baseline.snapshots.has(H.ROOT+'/sources/ventas/s'));
 a.ok(!Object.keys(baseline.patch).some(p=>p.startsWith('sv_client_history')));
 for(const [path,alter] of [
  ['sv_client_history_config',()=>null],
  ['sv_client_history_config',x=>({...x,ready:false})],
  [H.ROOT+'/sources/ventas/s',()=>null],
  [H.ROOT+'/sources/ventas/s',x=>({...x,row:{...x.row,totalCents:999}})],
  [H.ROOT+'/state',x=>({...x,generation:'stale'})]
 ])await a.rejects(plan(p=>p===path?alter(f.get(p)):f.get(p)),e=>['SV_CLIENT_HISTORY_INCOMPLETE','SV_PURCHASE_COMMERCIAL_PROJECTION'].includes(e.code),path);
 await a.rejects(f.project());
 const service=Recovery.create({...f.runtime,enabled:true});
 a.equal((await service.recover()).status,'projected');
 a.equal((await done).operationId,f.operationId);
 const rebuilt=await H.prepare({records:Object.fromEntries(H.domains.map(d=>[d,f.get('sisventas/'+d)||{}])),customers:{clients:f.get('sisventas/clientes'),structures:{},index:{}},owner:()=> 'u',generation:'receipt-history'});
 for(const [p,v] of Object.entries(rebuilt.patch))a.deepEqual(f.get(p),require('../cotizador/sale-financial-dependencies-model').normalizeRtdb(v),p);
});
