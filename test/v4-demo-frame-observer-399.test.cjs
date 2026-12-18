'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {observe}=require('./helpers/demo-frame-observer-399.cjs');
for(const phase of ['receipt','annul'])test('observador local sin envío '+phase,async()=>{
 let observed=false;
 const f=local({phase,kind:'linked',inventoryLeaves:true,verifiedOperator:true,indexedLeaves:true,
  clientFlow:client({drop:true}).clientFlow,prepareSeed:install,authorizeFrame:async input=>{
   const {frameHash,patch,actorUid,role,permissionRevision,accessVersion}=input;
   const sample={image:structuredClone(f.tree()),body:patch,actor:{uid:actorUid,role,permissionRevision,accessVersion},verifiedHash:frameHash};
   const inspect=observe(input);
   for(const mutate of [
    t=>t.body.sv_labor_guard=true,t=>delete t.body['sisventas/inventario_operativo/product/enCompra'],
    t=>t.actor.uid='otro',t=>t.actor.permissionRevision++,t=>t.actor.accessVersion++,
    t=>t.image.sv_chat_roles[actorUid].activo=false,t=>t.image.sv_labor_guard.fence='otro',
    t=>t.image.sv_client_history.v1.state.revision++,t=>t.image.sv_sale_financial_dependencies.v1.coverage.revision++,
    t=>t.image.sisventas.config.stockFlow.cutId='otro',t=>delete t.verifiedHash,t=>t.verifiedHash='otro'
   ]){
    const changed=structuredClone(sample);mutate(changed);a.throws(()=>inspect(changed),{code:'SV_DEMO_FRAME_MISMATCH'})
   }
   const stats=inspect(sample);console.log(phase,stats);a.throws(()=>inspect(sample),{reason:'duplicate'});
   observed=true;return {approved:false,frameHash}
  }});
 const res=await f.run();a.equal(observed,true);a.equal(res.attempts(),0);
});
