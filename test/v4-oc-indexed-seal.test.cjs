'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {demo}=require('./helpers/v4-oc-indexed-seal.cjs');
const {get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {digest}=require('../cotizador/labor-guard');
for(const phase of ['receipt','annul'])test('cobertura indivisible sin concesión '+phase,async t=>{
 let input,decision,proof,captured,reason;
 const f=local({kind:'linked',phase,verifiedOperator:true,indexedLeaves:true,inventoryLeaves:true,prepareSeed:install,
  authorizeFrame:async frame=>{
   input=frame;
   captured=structuredClone(f.tree());
   try{
    proof=contract.inspect(frame,actor,read);
    decision=contract.decide(frame,actor,read,proof);
    return decision;
   }catch(e){reason=e;throw e;}
  }});
 const read=p=>get(captured,p);
 const actor={uid:'actor',svAccessVersion:8},contract=demo(f.config.databaseURL);
 const result=await f.run();
 if(reason)throw reason;
 a.ok(input);a.equal(result.attempts(),0);a.deepEqual(f.tree(),f.before());

 a.equal(decision.approved,false);
 a.deepEqual(decision.verdict.filter(r=>r.status==='incompatible-service').map(r=>r.path),['sisventas/inventario_operativo/product/enCompra']);
 const paths=new Set(proof.rows.map(r=>r.path));
 a.equal(paths.size,proof.rows.length);
 for(const target of Object.keys(input.patch))a.ok([...paths].some(p=>p===target||p.startsWith(target+'/')),target);
 for(const row of proof.rows){
  const missing={...proof,rows:proof.rows.filter(r=>r!==row)};
  a.throws(()=>contract.verify(proof,missing));
 }
 for(const change of [x=>x.rows.pop(),x=>x.rows[0].next='other',x=>x.rows.push(x.rows[0]),x=>x.seal='other']){
  const bad=structuredClone(proof);change(bad);a.throws(()=>contract.decide(input,actor,read,bad));
 }
 for(const change of [x=>x.lease.expiresAt=0,x=>x.orderKey='other',x=>x.purpose='other',x=>x.cutId='other',
  x=>x.patch['sisventas/inventario_operativo/product/enCompra']=99]){
  const {frameHash,...bad}=structuredClone(input);change(bad);
  a.throws(()=>contract.decide({...bad,frameHash:digest(bad)},actor,read,proof));
 }
 for(const uid of ['other',null])a.throws(()=>contract.decide(input,{...actor,uid},read,proof));
 for(const path of ['sv_labor_guard','sv_chat_roles/actor','sv_permisos/administrativo','sv_access_resets/actor',
  'sv_client_history/v1/state','sv_sale_financial_dependencies/v1/sales/sale','sv_purchase_receipt_origins/v1/fixture-receipt-1'])
  a.throws(()=>contract.decide(input,actor,p=>p===path?{}:read(p),proof),undefined,path);
 const {frameHash,...expired}=structuredClone(input);
 expired.lease.expiresAt=0;expired.preconditions.sv_labor_guard=expired.lease;
 a.throws(()=>contract.inspect({...expired,frameHash:digest(expired)},actor,p=>p==='sv_labor_guard'?expired.lease:read(p)));
 a.deepEqual(contract.decide(input,actor,read,proof),decision);
 t.diagnostic(JSON.stringify({phase,targets:Object.keys(input.patch).length,coverage:paths.size}));
});
