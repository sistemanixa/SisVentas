'use strict';
// Ejecución exclusiva de Seguridad con namespace demo vacío y wrapper de laboratorio.
const {test}=require('node:test'),a=require('node:assert/strict');
const {run}=require('./f4-shared-manifests.cjs');
const {endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
test('F4 · árbol demo exclusivo con manifiestos',async t=>{
 const observer=trace(endpoint());
 a.deepEqual(await run(observer.request),{revision:3,commits:2});
 const report=observer.report();
 a.equal(report.seeds,1);a.equal(report.commits,2);
 t.diagnostic(JSON.stringify(report));
});
