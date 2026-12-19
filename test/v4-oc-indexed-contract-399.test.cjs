'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {digest}=require('../cotizador/labor-guard');
for(const phase of ['receipt','annul'])test('OC con índices · incompatibilidad de autoridad enCompra '+phase,{skip:!process.env.SV_OT_FIELDS_RULES_BASE},async()=>{
 const bytes=fs.readFileSync(process.env.SV_OT_FIELDS_RULES_BASE);
 a.equal(require('node:crypto').createHash('sha256').update(bytes).digest('hex'),'a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87');
 const root=JSON.parse(bytes).rules,inv=root.sisventas.inventario_operativo;
 for(const n of [root,root.sisventas,inv,inv.$a])a.ok(n['.write']===false||!Object.hasOwn(n,'.write'));
 const rule=inv.$a.enCompra['.write'];
 a.ok(rule.startsWith('(false)||(auth!=null&&auth.token.svLaborService!==true&&'));
 let captured;
 const f=local({phase,kind:'linked',inventoryLeaves:true,verifiedOperator:true,indexedLeaves:true,
  clientFlow:client({drop:true}).clientFlow,prepareSeed:install,authorizeFrame:async({frameHash,...input})=>{
   a.equal(digest(input),frameHash);captured=input;
   return {approved:false,frameHash}
  }});
 const result=await f.run();a.equal(result.attempts(),0);
 a.equal(captured.patch['sisventas/inventario_operativo/product/enCompra'],0);
 a.ok(captured.preconditions['sv_client_history/v1/state'].ready);
 a.ok(captured.preconditions['sv_sale_financial_dependencies/v1/coverage']);
 a.deepEqual(f.tree().sisventas,f.before().sisventas);
 console.log(phase,Object.keys(captured.patch).length,Object.keys(captured.preconditions).length);
});
