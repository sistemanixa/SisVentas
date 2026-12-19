'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {createVerifier}=require('./helpers/qa-rtdb-sequence.cjs');
const {run}=require('./helpers/f8-one-tree.cjs');
const {trace}=require('./helpers/shared-rtdb-trace.cjs');
const {createLab,endpoint}=require('./helpers/shared-rtdb-lab.cjs');
const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
const {setup,final}=require('./helpers/client-shared-tree.cjs');
test('F8 signed shared tree: single seed and six durable observations with fictional transport',async t=>{
 let state=null,writes=0,v,lab;
 const request=async(url,init)=>{
  a.equal(new URL(url).hostname,'127.0.0.1');
  if(init.method==='PUT'){
   a.equal(new Headers(init.headers).get('if-match'),JSON.stringify(String(writes)));
   state=require('../cotizador/payment-membership-index').normalizeRtdb(JSON.parse(init.body));writes++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(state,{headers:{etag:JSON.stringify(String(writes))}});
 };
 const env={FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0000'};
 for(const [k,val] of Object.entries(env)){
  const old=process.env[k];process.env[k]=val;
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
 const result=await run(t,{setup,final,oc,open({current,publicKeys}){
  lab=createLab({request:trace(endpoint(),request).request,current,publicKeys});
  v=createVerifier({databaseId:lab.databaseURL});
  return {...lab,async seed(initial){
   a.equal(writes,0);
   const out=await lab.seed(initial);
   v.observe({...await lab.read(),purpose:'baseline',databaseId:lab.databaseURL});
   return out;
  }};
 },async observe(event){
  a.equal(event.revision,writes);
  const databaseId=lab.databaseURL;
  const bad=alter=>{
   const copy=structuredClone({...event,databaseId});
   alter(copy);a.throws(()=>v.observe(copy));
  };
  bad(e=>e.revision++);
  bad(e=>e.databaseId+='-other');
  bad(e=>e.data.sisventas.pagos.p.monto++);
  bad(e=>delete e.data.sv_labor_indexes.paymentRefs_v1.byPayment.p);
  bad(e=>e.data.sv_commercial_pages.v1.records.sales.s.balanceCents++);
  bad(e=>e.data.sv_sale_delete_relations.v1.refs.orphan={fake:{fake:true}});
  bad(e=>e.data.sisventas.inventario_operativo.p0.general++);
  bad(e=>e.data.sisventas.listados_resumen.ordenes_trabajo.demoOrder._svListAttachments.pop());
  bad(e=>e.data.sisventas.listados_resumen.ordenes_trabajo.demoOrder._svListAttachments[0][0]='otra');
  if(event.purpose==='delivery')bad(e=>delete e.data.sisventas.ordenes_trabajo.ot.remitosEntrega[event.operationId]);
  if(event.purpose==='undoDelivery')bad(e=>e.data.sisventas.ordenes_trabajo.ot.audit.at(-1).reintegro++);
  if(event.purpose==='annul')bad(e=>delete e.data.sv_purchase_receipt_origins.v1.receipt01.reversedBy);
  if(event.purpose==='clientAddress')bad(e=>e.data.sisventas.clientes.demoAddr.direccion='Vieja');
  if(event.purpose==='clientDelete')bad(e=>e.data.sisventas.clientes.demoDelete={activo:true});
  if(event.revision>2)bad(e=>e.operationId='receipt01');
  a.equal(v.observe({...event,databaseId:lab.databaseURL}),event.purpose);
  t.diagnostic(event.purpose+' revision '+event.revision);
  const evidence=await lab.recover(event.operationId);
  a.equal(evidence.receipt.actorUid,'u');
  const {revision,data}=await lab.read();
  const retry={databaseId,kind:'retry',operationId:event.operationId,revision,data};
  a.throws(()=>v.observe({...retry,operationId:'unknown'}));
  a.throws(()=>v.observe({...retry,data:{...data,extra:true}}));
  a.equal(event.revision,revision);
  v.observe(retry);
 }});
 a.equal(writes,7);a.equal(result.revision,7);
 a.deepEqual(v.finish(),{commits:6,retries:6,rejections:0});
});
