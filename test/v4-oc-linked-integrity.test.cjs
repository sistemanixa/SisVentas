'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {purchase,account}=require('./helpers/f8-linked-purchase.cjs');
const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
const {createLab}=require('./helpers/shared-rtdb-lab.cjs');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
async function fixture(t,mutate){
 const {before,request}=await purchase(t,2,100,{shared:true});
 account(before,100);mutate?.(before);
 for(const [key,value]of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'})){
  const prior=process.env[key];process.env[key]=value;t.after(()=>{if(prior===undefined)delete process.env[key];else process.env[key]=prior;});
 }
 const keys={},publicKeys={};
 for(const purpose of ['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete']){
  keys[purpose]=generateKeyPairSync('ed25519');publicKeys[purpose]=keys[purpose].publicKey;
 }
 let state=null,seq=0,reads=0;
 const current=()=>({uid:'u',svAccessVersion:1});
 const lab=createLab({current,publicKeys,request:async(url,options)=>{
  if(options.method==='PUT'){
   if(new Headers(options.headers).get('if-match')!=='"'+seq+'"')return Response.json(state,{status:412});
   state=normalizeRtdb(JSON.parse(options.body));seq++;
  }else reads++;
  return Response.json(state,{headers:{etag:'"'+seq+'"'}});
 }});
 await lab.seed(before);
 const send=(purpose,operationId,port=lab)=>oc({purpose,operationId,lab:port,current,request,keys:keys[purpose]});
 return {send,lab,stats:()=>({seq,reads})};
}
test('dos intentos concurrentes de la misma sesión con IDs distintos sobre cada revisión de una OC señada',async t=>{
 const {lab,send,stats}=await fixture(t);
 for(const purpose of ['receipt','annul']){
  const ids=['a','b'].map(letter=>purpose+'0'+letter);
  const outcomes=await Promise.allSettled(ids.map(id=>send(purpose,id)));
  const winners=outcomes.filter(r=>r.status==='fulfilled');
  a.equal(winners.length,1,JSON.stringify(outcomes.map(r=>r.reason?.message)));
  const {tree,packet}=winners[0].value;
  account(tree,100);
  const s=tree.sisventas;
  a.deepEqual([s.ventas.s.costoTotal,s.inventario_operativo.p0.general],purpose==='receipt'?[44,2]:[40,0]);
  for(const id of ids)a.equal(Boolean(await lab.recover(id)),id===packet.frame.operationId);
 }
 a.equal(stats().seq,3);
});
for(const [name,mutate] of [
 ['resumen financiero',b=>b.sv_sale_financial_dependencies.v1.sales.s.sourceHash='foreign'],
 ['revisión de venta futura',b=>b.sv_client_history.v1.sources.ventas.s.row.revision=b.sv_client_history.v1.state.revision+1],
 ['revisión de pago ausente',b=>delete b.sv_client_history.v1.sources.pagos.p.row.revision],
 ['referencia financiera ausente',b=>{
  const f=require('../cotizador/sale-financial-dependencies-model'),path='sisventas/ventas/s';
  const [type,id]=f.image(path,b.sisventas.ventas.s).tokens[0].split('/');delete b.sv_sale_financial_dependencies.v1.references[type][id][f.digest(path)];
 }],
 ['historial saldo',b=>b.sv_client_history.v1.sources.ventas.s.row.balanceCents++],
 ['historial pago',b=>b.sv_client_history.v1.sources.pagos.p.row.receivedCents++],
 ['pago sin actualizar índice',b=>b.sisventas.pagos.p.monto++],
 ['historial venta ausente',b=>delete b.sv_client_history.v1.sources.ventas.s]
])test('no confirmar sobre inconsistencia previa de '+name,async t=>{
 const {lab,send,stats}=await fixture(t,mutate);
 await a.rejects(send('receipt','receipt01'));
 a.equal(stats().seq,1);a.equal(await lab.recover('receipt01'),null);
});

test('historial de cobros y espejo en lote firmado compartido',async t=>{
 const flag='sv_sale_payment_history/v1/current/s/complete';
 const {lab,send}=await fixture(t,b=>{
  b.sv_sale_payment_history={v1:{coverage:{ready:true},current:{s:{complete:true},other:{complete:true}}}};
 });
 const {data:initial}=await lab.read();
 for(const purpose of ['receipt','annul']){
  const {tree,packet}=await send(purpose,purpose+'01');
  const {patch}=packet.frame;
  a.deepEqual(Object.keys(patch).filter(p=>p.startsWith('sv_sale_payment_history/')),[flag]);
  a.equal(patch[flag],false);
  const h=tree.sv_sale_payment_history.v1;
  a.deepEqual([h.coverage.ready,h.current.s.complete,h.current.other.complete],[true,false,true]);
  const s=tree.sisventas;
  a.deepEqual(s.pagos,initial.sisventas.pagos);
  for(const root of [s,s.compras_resumen])a.equal(root.inventario_operativo.p0.general,purpose==='receipt'?2:0);
  account(tree,100);
  a.ok(await lab.recover(purpose+'01'));
  a.deepEqual((await lab.read()).data,tree);
 }
});

test('F8 con seña: trazabilidad SDK y rechazo de OLD de cobros distinto aun con firma válida',async t=>{
 const H=require('./helpers/f8-operator.cjs'),connect=H.connect;
 const issuer=require('../cotizador/purchase-commercial-issuer'),create=issuer.create;
 const sessionId='demo-pagos123';
 const slot=require.cache[require.resolve('../cotizador/purchase-commercial-issuer')];
 t.after(()=>{slot.exports=issuer;});
 slot.exports={...issuer,create:opts=>create({...opts,paymentHistoryDemo:{
  sessionId,store:opts.store,current:id=>id===sessionId,databaseURL:'http://127.0.0.1:1/?ns=demo-purchase-interleave'
 }})};
 const History=require('../cotizador/sale-payment-history-projection');
 const F=require('../cotizador/sale-financial-dependencies-model');
 const path=History.ROOT+'/current/s/complete',sale='sisventas/ventas/s',trace=[];
 t.mock.method(H,'connect',async(b,...args)=>{
  const out=await connect(b,...args),{f,kinds}=out,update=f.sdk.update;
  const state=b.state;
  Object.assign(state.sv_purchase_protocol.config,{schema:2,paymentHistorySession:sessionId});
  const snapshot=History.prepare({sales:state.sisventas.ventas,payments:state.sisventas.pagos,index:state.sv_labor_indexes.paymentRefs_v1});
  require('./helpers/labor-ui-flow.cjs').apply(state,snapshot);
  a.equal(f.get(path),true);
  f.sdk.update=async(ref,patch)=>{
   if(Object.keys(patch).some(k=>k.startsWith('sv_purchase_requests/')))return update(ref,patch);
   const kind=kinds.at(-1),approval=f.get('sv_purchase_approvals/'+f.operationId);
   const source=Object.values(approval.records).find(r=>r.path===sale);
   const before=f.get(sale);
   if(source)a.equal(source.beforeSourceHash,F.sourceDigest(before));
   const needed=History.invalidate(patch)[path]===false;
   await update(ref,patch);
   a.equal(needed,F.sourceDigest(before)!==F.sourceDigest(f.get(sale)));
   a.equal(needed,kind!=='save-materials');
   const rebuilt=History.prepare({sales:state.sisventas.ventas,payments:state.sisventas.pagos,index:state.sv_labor_indexes.paymentRefs_v1});
   a.deepEqual(rebuilt[History.ROOT].records.s.paymentHistory,snapshot[History.ROOT].records.s.paymentHistory);
   trace.push({kind,needed,included:patch[path]===false,complete:f.get(path)});
  };
  return out;
 });
 const {lab,send,stats}=await fixture(t);
 a.deepEqual(trace.map(x=>x.kind),['prepare-sale','save-materials','confirm']);
 t.diagnostic(JSON.stringify(trace));
 for(const purpose of ['receipt','annul']){
  const prior=await lab.read(),flag=prior.data.sv_sale_payment_history.v1.current.s.complete;
  a.equal(typeof flag,'boolean');
  let attempts=0,observedOld;
  const stale={...lab,read:async()=>{
   const copy=await lab.read();
   copy.data.sv_sale_payment_history.v1.current.s.complete=!flag;
   return copy;
  },commit:q=>{
   attempts++;
   observedOld=q.init.demoFrame.frame.preconditions[path];
   return lab.commit(q);
  }};
  const id=purpose+'02',seq=stats().seq;
  await a.rejects(send(purpose,id,stale));
  a.equal(attempts,1);a.equal(observedOld,!flag);a.equal(stats().seq,seq);
  a.deepEqual(await lab.read(),prior);a.equal(await lab.recover(id),null);
  const {tree,packet:{frame}}=await send(purpose,purpose+'01');
  a.equal(frame.preconditions[path],flag);
  a.deepEqual(frame.preconditions[sale],prior.data.sisventas.ventas.s);
  a.equal(frame.patch[path],false);
  a.equal(tree.sv_sale_payment_history.v1.current.s.complete,false);
  a.deepEqual(tree.sisventas.pagos,prior.data.sisventas.pagos);
  account(tree,100);
  a.ok(await lab.recover(frame.operationId));
 }
 a.deepEqual(trace.filter(x=>x.needed&&(!x.included||x.complete!==false)).map(x=>x.kind),[],
  'Toda venta modificada exige invalidación de cobros en el mismo lote aprobado');
});
