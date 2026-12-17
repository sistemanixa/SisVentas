'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {digest}=require('../cotizador/labor-guard');
function sorted(t,reverse){
 return JSON.parse(JSON.stringify(t,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]).sort(([k],[l])=>reverse?(k<l?1:-1):k<l?-1:1)):v));
}
for(const phase of ['receipt','annul'])for(const leaves of [false,true]){
 test('mismo alcance y saldo ante orden de claves RTDB '+phase+' hojas '+leaves,async()=>{
  const paths=[];
  for(const order of ['original','ascending','descending']){
   const f=local({kind:'linked',phase,prepareSeed:install,inventoryLeaves:leaves,verifiedOperator:leaves});
   const seed=f.config.seed;f.config.seed=t=>seed(order==='original'?t:sorted(t,order==='descending'));
   const r=await f.run();a.equal(r.reply.status,200);
   paths.push(Object.keys(r.patch).sort());
   a.deepEqual(f.tree().sisventas.pagos,f.before().sisventas.pagos);
   const b={sisventas:f.tree().sisventas};await install(b);
   a.deepEqual(f.tree().sv_client_history,wire(b.sv_client_history));
   b.sv_sale_financial_dependencies.v1.coverage.revision++;
   a.deepEqual(f.tree().sv_sale_financial_dependencies,wire(b.sv_sale_financial_dependencies));
  }
  a.deepEqual(paths[1],paths[0]);a.deepEqual(paths[2],paths[0]);
  console.log(phase,leaves,paths[0].length,digest(paths[0]));
 });
}
