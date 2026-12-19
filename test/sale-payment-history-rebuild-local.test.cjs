'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createBackend,apply}=require('./helpers/labor-ui-flow.cjs');
const {createLaborGuard}=require('../cotizador/labor-guard');
const {createPaymentCommands}=require('../cotizador/payment-commands');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
const {create}=require('../cotizador/sale-payment-history-rebuild-local');
const user=uid=>({uid,claims:{uid,name:'Persona ficticia'}});
const u=user('u'),v=user('v');
function request(id='one',amount=30){
 return {id:'payment-local-'+id,kind:'registrar',opciones:{grupoPago:'group_'+id,montoTotal:amount,
  solicitudes:[{ventaFbKey:'s',pagoKey:id,monto:amount,pago:{fecha:'2026-12-01'}}]}};
}
const annul={id:'annul-local-one',kind:'anular',ventaKey:'s',pagoKey:'one',motivo:'Prueba'};
function setup({extra=1,alias=false}={}){
 const ventas={s:{id:'V-001',total:200,totalPagado:20}},pagos={initial:{ventaFbKey:'s',monto:20}};
 for(let i=0;i<extra;i++)ventas['v'+i]={id:'V-'+(200+i),total:100,totalPagado:0};
 if(alias)ventas.another={id:'V-002',ventaKey:'s',total:200};
 const f=createBackend({ventas,pagos},{secondCommercialActor:true});
 apply(f.state,I.buildIndex(pagos,{generation:'fixture-history',ready:true}).patch);
 const seed=H.prepare({sales:ventas,payments:pagos,index:f.get(I.INDEX_ROOT)});
 apply(f.state,seed);
 const state={revision:1,databaseId:'demo',sessionId:'fixture-1',permissionRevision:1,complete:true,
  writes:[],commands:0,reads:0,authorized:true,exclusive:true};
 const metadata=(actor,t)=>({
  databaseId:state.databaseId,sessionId:state.sessionId,permissionRevision:state.permissionRevision,
  authorized:state.authorized&&f.get('sv_chat_roles/'+actor.uid+'/activo')===true,
  actorUid:actor.uid,exclusive:state.exclusive,guard:f.get('sv_labor_guard'),complete:state.complete,
  revision:state.revision,receipt:f.get('sv_labor_receipts/'+t.operationId),
  indexCoverage:f.get(I.COVERAGE_PATH),historyCoverage:f.get(H.ROOT+'/coverage')
 });
 const getSnapshot=(actor,t)=>({
  ...metadata(actor,t),index:f.get(I.INDEX_ROOT),
  sales:f.get('sisventas/ventas'),payments:f.get('sisventas/pagos'),previous:f.get(H.ROOT)
 });
 const source={kind:'exclusive-local-v1',
  readExclusive(actor,t){
   state.reads++;return getSnapshot(actor,t);
  },
  async commitExclusive(actor,t,decide){
   await state.interleave?.();
   // Una única sección síncrona desde el control hasta aplicar el lote.
   const patch=decide(metadata(actor,t));
   if(!patch)return {committed:false,revision:state.revision};
   if(state.fail)throw Error('Proyección no disponible');
   a.ok(Object.keys(patch).every(p=>p.startsWith(H.ROOT+'/')));
   const result=structuredClone(f.state);apply(result,patch);
   f.state.sv_sale_payment_history=result.sv_sale_payment_history;
   state.revision++;state.writes.push(patch);
   if(state.loseProjection)throw Error('No llegó el acuse de la proyección');
   return {committed:true,revision:state.revision};
  }
 };
 const db={ref:path=>({get:async()=>({val:()=>f.get(path)})})};
 const store={...f.store,async commit(...args){
  await f.store.commit(...args);state.revision++;
  if(state.loseBusiness)throw Object.assign(Error('No llegó el acuse del cobro'),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});
 }};
 function open(){
  const guard=createLaborGuard({store,salePaymentHistory:true,salePaymentHistorySequence:true});
  const payments=createPaymentCommands({authorize:f.gateway.authorize,db,guard,store,enabled:true});
  return create({commands:{execute(...args){state.commands++;return payments.execute(...args);}},source});
 }
 function current(){
  const h=f.get(H.ROOT+'/coverage'),c=f.get(I.COVERAGE_PATH);
  return h.ready===true&&c?.ready===true&&['generation','sequence','matcherHash'].every(k=>h[k]===c[k]);
 }
 return {...f,tree:f.state,state,open,current,source,api:open()};
}
test('Registro y anulación reconstruyen la pareja y conservan la revisión común de las demás ventas',async()=>{
 const f=setup();
 const one=await f.api.execute(u,request());
 a.equal(one.committed,true);a.equal(one.historyStatus,'ready');
 a.equal(f.get(H.ROOT+'/records/s/paymentHistory/paidAmount'),50);
 a.equal(f.get(H.ROOT+'/records/s/paymentHistory/count'),2);
 a.equal(f.current(),true);
 const two=await f.api.execute(u,annul);
 a.equal(two.historyStatus,'ready');a.equal(f.current(),true);
 const h=f.get(H.ROOT);
 a.equal(h.records.s.paymentHistory.paidAmount,20);
 a.equal(h.records.s.paymentHistory.payments.find(p=>p.fbKey==='one').anulado,true);
 a.equal(h.coverage.sequence,2);a.equal(h.coverage.revision,3);
 for(const id of ['s','v0']){
  a.equal(h.records[id].revision,3);a.equal(h.current[id].revision,3);
 }
 for(const patch of f.state.writes){
  a.equal(Object.keys(patch).length,5);
  a.ok(patch[H.ROOT+'/records/v0/revision']);
  a.equal(patch[H.ROOT+'/records/v0'],undefined);
 }
 a.equal(f.commits.length,2);a.equal(f.state.writes.length,2);
});
test('Fallo posterior al cobro deja recibo y resultado confirmado, al reabrir se repara sólo la vista',async()=>{
 const f=setup();f.state.fail=true;
 const result=await f.api.execute(u,request());
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');a.equal(f.current(),false);
 const receipt=f.get('sv_labor_receipts/'+request().id);
 a.equal(receipt.result.committed,true);
 a.equal(f.get('sisventas/ventas/s/totalPagado'),50);
 f.state.fail=false;
 const resolved=await f.open().resolve(u,request());
 a.equal(resolved.historyStatus,'ready');a.equal(f.current(),true);
 a.equal((await f.open().resolve(u,request())).historyStatus,'ready');
 a.equal(f.state.commands,1);a.equal(f.commits.length,1);a.equal(f.state.writes.length,1);
 a.deepEqual(f.get('sv_labor_receipts/'+request().id),receipt);
});
test('Dos cobros se intercalan y la reconstrucción antigua no sobreescribe la nueva',async()=>{
 const f=setup();let saved;
 f.state.interleave=async()=>{
  f.state.interleave=null;
  const next=await f.open().execute(v,request('two',40));
  a.equal(next.historyStatus,'ready');saved=f.get(H.ROOT);
 };
 const result=await f.api.execute(u,request());
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');
 a.equal(f.get(H.ROOT+'/records/s/paymentHistory/paidAmount'),90);a.deepEqual(f.get(H.ROOT),saved);
 a.equal(f.current(),true);a.equal(f.state.writes.length,1);
 a.equal((await f.open().resolve(u,request())).historyStatus,'ready');
 a.equal(f.commits.length,2);a.equal(f.state.commands,2);a.equal(f.state.writes.length,1);
});
test('Un alias técnico válido puede exigir actualizar otra venta en el mismo corte',async()=>{
 const f=setup({alias:true});
 a.equal((await f.api.execute(u,request())).historyStatus,'ready');
 for(const id of ['s','another'])a.equal(f.get(H.ROOT+'/records/'+id+'/paymentHistory/paidAmount'),50);
 a.equal(f.get('sisventas/ventas/another/totalPagado'),null);
});
for(const lose of ['loseProjection','loseBusiness'])test('Pérdida de acuse '+lose+' se resuelve por recibo, sin segunda operación',async()=>{
 const f=setup();f.state[lose]=true;
 if(lose==='loseBusiness'){
  const answer=await f.api.execute(u,request());
  a.equal(answer.committed,true);a.equal(answer.recovered,true);
 }
 else a.equal((await f.api.execute(u,request())).historyStatus,'pending');
 f.state[lose]=false;
 const ack=await f.open().resolve(u,request());
 a.equal(ack.committed,true);a.equal(ack.historyStatus,'ready');a.equal(f.current(),true);
 a.equal(f.commits.length,1);a.equal(f.state.commands,1);a.equal(f.state.writes.length,1);
});
test('No se regenera con recibo ausente, otro operador o un cuerpo distinto',async()=>{
 const f=setup();f.state.fail=true;
 await f.api.execute(u,request());f.state.fail=false;
 for(const [actor,body] of [[v,request()],[u,request('one',31)],[u,request('not-found')]]){
  const r=await f.open().resolve(actor,body);
  a.deepEqual(r,{status:'unknown',operationId:body.id});
 }
 a.equal(f.state.commands,1);a.equal(f.state.writes.length,0);a.equal(f.current(),false);
});
for(const field of ['databaseId','sessionId','permissionRevision','revision','authorized','exclusive','complete','guard','index','receipt'])
 test('Se conserva el retiro ante cambio concurrente de '+field,async()=>{
  const f=setup();
  f.state.interleave=()=>{
   if(['guard','index','receipt'].includes(field))return;
   f.state[field]=typeof f.state[field]==='number'?f.state[field]+1:typeof f.state[field]==='string'?'other':false;
  };
  const original=f.source.commitExclusive;
  if(['guard','index','receipt'].includes(field))f.source.commitExclusive=(actor,t,decide)=>original(actor,t,s=>{
   if(field==='index')s.indexCoverage.sequence++;
   else if(field==='guard')s.guard={fence:'other'};
   else s.receipt.actorUid='v';
   return decide(s);
  });
  const result=await f.open().execute(u,request());
  a.equal(result.committed,true);a.equal(result.historyStatus,'pending');
  a.equal(f.state.writes.length,0);a.equal(f.current(),false);
 });

test('Si el negocio no se confirmó, la recuperación no crea el pago ni releva al comando',async()=>{
 const f=setup(),before=structuredClone(f.tree);
 f.setRejectPatch(()=>{throw Object.assign(Error('Incierto'),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});});
 await a.rejects(f.api.execute(u,request()),{code:'SV_LABOR_COMMIT_UNCONFIRMED'});
 const retry=await f.open().resolve(u,request());
 a.equal(retry.status,'unknown');a.deepEqual(f.tree,before);
 a.equal(f.commits.length,0);a.equal(f.state.writes.length,0);a.equal(f.state.commands,1);
});
test('La anulación confirmada conserva su recibo y se regenera sin anular de nuevo',async()=>{
 const f=setup();await f.api.execute(u,request());
 f.state.fail=true;
 const result=await f.api.execute(u,annul);
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');a.equal(f.current(),false);
 a.equal(f.get('sisventas/ventas/s/totalPagado'),20);
 const receipt=f.get('sv_labor_receipts/'+annul.id);
 f.state.fail=false;const recovered=await f.open().resolve(u,annul);
 a.equal(recovered.historyStatus,'ready');a.deepEqual(f.get('sv_labor_receipts/'+annul.id),receipt);
 a.equal(f.get(H.ROOT+'/records/s/paymentHistory/paidAmount'),20);
 a.equal(f.state.commands,2);a.equal(f.commits.length,2);a.equal(f.state.writes.length,2);
});
for(const field of ['bucket','payment','sales','previous','withdrawn','role'])
 test('La recuperación no reabre una imagen inválida por '+field,async()=>{
  const f=setup();f.state.fail=true;
  await f.api.execute(u,request());f.state.fail=false;
  const path=I.bucketPath('technical','s')+'/one';
  const target={bucket:path,payment:'sisventas/pagos/one',sales:'sisventas/ventas/v0',
   previous:H.ROOT+'/current/v0/complete',withdrawn:H.ROOT+'/coverage/ready',role:'sv_chat_roles/u/activo'}[field];
  apply(f.tree,{[target]:['bucket','payment','sales'].includes(field)?null:false});
  f.state.revision++;
  const before=structuredClone(f.tree);
  const result=await f.open().resolve(u,request());
  if(field==='role')a.equal(result.status,'unknown');else a.equal(result.historyStatus,'pending');
  a.deepEqual(f.tree,before);a.equal(f.state.commands,1);a.equal(f.state.writes.length,0);a.equal(f.current(),false);
 });
test('Un acuse afirmativo sin decisión bajo exclusión no es evidencia de reconstrucción',async()=>{
 const f=setup();let late;
 f.source.commitExclusive=async(_,t,decide)=>{late=decide;return {committed:true,revision:f.state.revision+1};};
 const result=await f.open().execute(u,request());
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');
 a.throws(()=>late({}),{code:'SV_HISTORY_REVIEW'});
 a.equal(f.current(),false);a.equal(f.state.writes.length,0);
});
test('Un corte grande conserva sólo cambios y revisiones, con paridad exacta frente a prepare',async t=>{
 const f=setup({extra:249});
 const previous=f.get(H.ROOT),result=await f.api.execute(u,request());
 a.equal(result.historyStatus,'ready');
 const expected=H.prepare({sales:f.get('sisventas/ventas'),payments:f.get('sisventas/pagos'),index:f.get(I.INDEX_ROOT),previous});
 a.deepEqual(expected[H.ROOT],f.get(H.ROOT));
 const patch=f.state.writes[0],writes=Object.keys(patch).length;
 const size=v=>Buffer.byteLength(JSON.stringify(v));
 a.equal(writes,501);a.ok(size(patch)<size(expected));
 t.diagnostic(JSON.stringify({sales:250,patchPaths:writes,patchBytes:size(patch),fullBytes:size(expected)}));
});
test('Sin fuente exclusiva o sin comando real no se instala la actualización local',()=>{
 const f=setup();
 a.throws(()=>create({commands:{execute(){}},source:{...f.source,kind:'plain'}}),TypeError);
 a.throws(()=>create({commands:{execute(){}},source:{...f.source,commitExclusive:null}}),TypeError);
 a.throws(()=>create({source:f.source}),TypeError);
});

test('Sin capacidad para la imagen completa se conserva el pago y queda retirada la vista',async()=>{
 const f=setup();
 f.tree.sisventas.ventas.v0.notas='x'.repeat(8*1024*1024);
 f.state.revision++;
 const r=await f.api.execute(u,request());
 a.equal(r.committed,true);a.equal(r.historyStatus,'pending');
 a.equal(f.get('sisventas/ventas/s/totalPagado'),50);
 a.equal(f.current(),false);a.equal(f.state.writes.length,0);
});
test('Una venta reconvertida durante el retiro requiere un nuevo corte autorizado',async()=>{
 const f=setup();f.state.fail=true;
 await f.api.execute(u,request());
 f.tree.sisventas.ventas.v0.conversionId='otro-ciclo';f.state.revision++;
 f.state.fail=false;
 const r=await f.open().resolve(u,request());
 a.equal(r.committed,true);a.equal(r.historyStatus,'pending');
 a.equal(f.current(),false);a.equal(f.state.writes.length,0);a.equal(f.state.commands,1);
});
test('Dos recuperaciones del mismo comprobante publican una sola revisión',async()=>{
 const f=setup();f.state.fail=true;
 await f.api.execute(u,request());f.state.fail=false;
 const results=await Promise.all([f.open().resolve(u,request()),f.open().resolve(u,request())]);
 a.ok(results.every(x=>x.committed===true));a.ok(results.some(x=>x.historyStatus==='ready'));
 a.equal(f.get(H.ROOT+'/coverage/revision'),2);a.equal(f.current(),true);
 a.equal(f.state.writes.length,1);a.equal(f.commits.length,1);a.equal(f.state.commands,1);
});
test('La anulación con rechazo del negocio no solicita regeneración',async()=>{
 const f=setup();
 await a.rejects(f.api.execute(u,annul),{statusCode:409});
 a.equal(f.commits.length,0);a.equal(f.state.reads,0);a.equal(f.state.writes.length,0);a.equal(f.current(),true);
});
