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
