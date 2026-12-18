'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {demo,databaseURL}=require('./helpers/v4-oc-demo-authority.cjs');
const {receiver}=require('./helpers/demo-frame-receiver-399.cjs');
for(const phase of ['receipt','annul'])test(phase+' contrato real del emisor en memoria',async()=>{
 const pair=await capture('linked'),initial=phase==='receipt'?pair.before:pair.after;
 await install(initial);
 let report,error;
 const db=demo({initial,current:()=>({uid:'actor',svAccessVersion:8}),loseAck:true,inspectWire:(cfg,u,o,tree)=>{
  try{
   const check=receiver(cfg);
   a.throws(()=>check(u,{...o,demoFrame:null},tree));
   report=check(u,o,tree);
   a.throws(()=>check(u,o,tree),{reason:'duplicate'});
  }catch(e){error=e;throw e}
 }});
 const c=client({drop:true});
 await c.clientFlow({handler:db.handle,databaseURL,orderKey:'order',order:initial.sisventas.ordenes.order,kind:'linked',phase,read:db.read});
 if(error)throw error;
 a.ok(report?.observed);
 a.equal(report.destinations,phase==='receipt'?101:77);
 a.equal(db.writes(),1);
 a.equal(c.posts.length,1);
});
