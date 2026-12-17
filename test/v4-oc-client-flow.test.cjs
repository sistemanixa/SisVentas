'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
for(const kind of ['linked','standalone'])for(const phase of ['receipt','annul']){
 for(const mode of ['ack','lost','foreign','denied']){
  test(kind+' '+phase+' cliente y servicio '+mode,async()=>{
   let change='none';
   const c=client({drop:mode==='lost',filterResponse:r=>mode==='foreign'?{...r,operationId:'other'}:r,
    filterRead:(p,v)=>!p.startsWith('sv_purchase_receipt_origins/')||change==='none'?v:
     change==='missing'?null:{...v,orderKey:'other'}});
   const f=local({kind,phase,clientFlow:c.clientFlow,lost:mode==='lost',prepareSeed:async t=>{
    await install(t);if(mode==='denied')t.sv_chat_roles.actor.activo=false;
   }});
   const r=await f.run(),after=structuredClone(f.tree());
   a.equal(c.posts.length,1);a.equal(c.posts[0].id,r.intent.operationId);
   if(mode==='denied'){
    a.equal(r.reply.status,409);a.equal(r.attempts(),0);a.deepEqual(after,f.before());a.ok(c.error);
    a.equal(c.pending.size,1);return;
   }
   a.equal(r.reply.status,200);a.equal(r.attempts(),1);
   if(mode==='ack'){
    a.equal(c.error,undefined);a.equal(c.pending.size,0);
   }else{
    a.match(c.error,/UNCONFIRMED/);a.equal(c.pending.size,1);
    const saved=[...c.pending];
    for(change of ['missing','foreign']){
     a.equal((await c.resolve()).status,'unknown');a.deepEqual([...c.pending],saved);
    }
    change='none';
    const ack=await c.resolve();
    a.equal(ack.status,'committed');a.equal(ack.operationId,r.intent.operationId);a.equal(ack.recovered,true);
   }
   a.equal((await c.resolve()).status,'none');a.equal(c.pending.size,0);
   a.equal(c.posts.length,1);a.equal(r.attempts(),1);a.deepEqual(f.tree(),after);
  });
 }
}
