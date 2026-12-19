'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const helper=require.resolve('./helpers/sale-payment-history-sqlite.cjs');
const {initialize,connect}=require(helper);
const {open}=require('./helpers/oc-integral-sqlite.cjs');
const {create}=require('../js/core/sale-payment-history.v1');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
function request(id='one',amount=30){
 return {id:'payment-local-'+id,kind:'registrar',opciones:{grupoPago:'group_'+id,montoTotal:amount,
  solicitudes:[{ventaFbKey:'s',pagoKey:id,monto:amount,pago:{fecha:'2026-12-01'}}]}};
}
const annul={id:'annul-local-one',kind:'anular',ventaKey:'s',pagoKey:'one',motivo:'Prueba'};
const failed=()=>{throw Error('Fallo local');};
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-pay-')),file=path.join(dir,'lab.sqlite'),clients=new Set();
 t.after(()=>{
  for(const c of clients)c.close();
  for(const ext of ['','-shm','-wal'])fs.rmSync(file+ext,{force:true});
  fs.rmdirSync(dir);
 });
 const databaseId=initialize(file);
 const session={databaseId,uid:'u',sessionId:'A',permissionRevision:1};
 function use(fn){
  const db=open(file);
  try{return fn(db);}finally{db.close();}
 }
 function client(hooks={},s=session){
  const c=connect(file,()=>s,hooks);clients.add(c);return c;
 }
 function close(c){c.close();clients.delete(c);}
 const point=p=>use(db=>db.point(p));
 const count=()=>use(db=>db.count());
 function restart(){
  for(const c of clients)close(c);
  session.sessionId+='R';return client();
 }
 return {client,restart,close,session,file,point,count,mutate:(p,v)=>use(db=>db.mutate(p,v))};
}
async function sdk(c,after){
 const app={},detail={style:{}},paths=[];
 const env={SVSalePaymentHistorySDK:true,fbDB:{app},fbAuth:{app,currentUser:{uid:'u'}},currentRole:'admin',currentUserUid:'u',
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:()=>true,location:{hash:'#/detalle'},
  document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),
  fbRef:(db,p)=>p,fbGet:async p=>{
   const data=c.readPoint(p);paths.push(p);
   if(paths.length===1)await after?.();
   return {val:()=>data};
  }};
 const api=create(env);
 try{
  const opening=api.opening(()=>true),sale=await opening.read('s');opening.commit(sale);env._ventaDetalleActual=sale;
  const value=await api.ensure(sale);
  a.deepEqual(paths,[H.ROOT+'/records/s','sisventas/ventas/s',H.ROOT+'/current/s']);
  return value;
 }finally{api.dispose();}
}
function totals(f,amount,count){
 a.equal(f.point('sisventas/ventas/s/totalPagado'),amount);
 a.equal(f.point(H.ROOT+'/records/s/paymentHistory/paidAmount'),amount);
 a.equal(f.point(H.ROOT+'/coverage/sequence'),count);
 a.equal(f.point(I.COVERAGE_PATH+'/sequence'),count);
 a.equal(f.count(),count);
 a.equal(f.point('sv_labor_guard'),null);
}
test('Registro y anulación en el mismo archivo, recarga y reintentos sin duplicar',async t=>{
 const f=fixture(t),c=f.client();
 a.deepEqual(await c.resume(),{status:'none'});
 for(const [body,amount,n] of [[request(),50,1],[annul,20,2]]){
  const api=n===1?c:f.restart();
  a.equal((await api.execute(body)).historyStatus,'ready');
  totals(f,amount,n);
  const value=await sdk(api);
  a.equal(value.status,'ready');a.equal(value.paidAmount,amount);
  a.equal(value.payments.length,2);
  a.equal(value.payments.find(x=>x.fbKey==='one').anulado===true,n===2);
  a.equal((await api.execute(body)).committed,true);
  a.equal(api.counters.business,1);a.equal(api.counters.published,1);
  a.equal(f.point('localPaymentLab/revision'),1+2*n);
  totals(f,amount,n);
 }
});
for(const body of [request(),annul])test('Corte de proceso después de confirmar '+body.kind+' y recuperación sin reenviar',async t=>{
 const f=fixture(t),undo=body.kind==='anular';
 if(undo){const c=f.client();await c.execute(request());f.close(c);}
 const processCode=`const {connect}=require(process.argv[1]),{file,session,body}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const c=connect(file,()=>session,{afterBusiness(){process.exit(77);}});
 c.execute(body).then(()=>process.exit(1));`;
 const child=spawnSync(process.execPath,['-e',processCode,helper],{input:JSON.stringify({file:f.file,session:f.session,body}),encoding:'utf8'});
 a.equal(child.status,77,child.stderr);
 const c=f.restart();
 a.equal(f.point('sisventas/ventas/s/totalPagado'),undo?20:50);
 a.equal(f.point(H.ROOT+'/records/s/paymentHistory/paidAmount'),undo?50:20);
 a.throws(()=>c.readPoint(H.ROOT+'/records/s'),{code:'SV_HISTORY_REVIEW'});
 a.throws(()=>c.readPoint(H.ROOT+'/current/s'),{code:'SV_HISTORY_REVIEW'});
 a.deepEqual(await c.resume(),{committed:true,operationId:body.id,historyStatus:'ready'});
 a.equal((await sdk(c)).paidAmount,undo?20:50);
 a.deepEqual(c.counters,{commands:0,business:0,published:1});
 const d=f.restart();a.equal((await d.resume()).historyStatus,'ready');
 a.deepEqual(d.counters,{commands:0,business:0,published:0});totals(f,undo?20:50,undo?2:1);
});

test('Rollback del lote de pago incluye recibo, correlación e índice',async t=>{
 const f=fixture(t),c=f.client({insideBusiness:failed});
 await a.rejects(c.execute(request()),/Fallo local/);
 a.equal(f.point('sv_labor_receipts/payment-local-one'),null);
 a.equal(f.point('sisventas/pagos/one'),null);
 a.equal(f.point('localPaymentLab/last/u'),null);
 a.deepEqual(await f.restart().resume(),{status:'none'});totals(f,20,0);
});
test('Acuse de negocio perdido y fallo en mitad de la proyección dejan cobro confirmado, sin éxito falso',async t=>{
 const f=fixture(t),c=f.client({afterBusiness:failed,insidePublish:failed});
 const before=f.point(H.ROOT);
 a.deepEqual(await c.execute(request()),{committed:true,operationId:request().id,recovered:true,historyStatus:'pending'});
 a.deepEqual(f.point(H.ROOT),before);a.equal(f.count(),1);
 const d=f.restart();
 a.equal((await d.resolve(request('one',40))).status,'unknown');
 await a.rejects(d.execute(request('one',40)),{statusCode:409});
 a.equal((await d.resume()).historyStatus,'ready');totals(f,50,1);
});
test('Acuse de publicación perdido tras persistir, revisión sin segundo lote',async t=>{
 const f=fixture(t),c=f.client({afterPublish:failed});
 const paid=await c.execute(request());a.equal(paid.committed,true);a.equal(paid.historyStatus,'pending');
 totals(f,50,1);const d=f.restart();
 a.equal((await d.resume()).historyStatus,'ready');
 a.deepEqual(d.counters,{commands:0,business:0,published:0});
 a.equal(f.point('localPaymentLab/revision'),3);
});
test('Dos conexiones, una publicación nueva gana y la anterior se descarta sin retroceder saldo',async t=>{
 const f=fixture(t),d=f.client({},{...f.session,uid:'v',sessionId:'B'});
 const c=f.client({beforePublish:async()=>{a.equal((await d.execute(request('two',40))).historyStatus,'ready');}});
 const result=await c.execute(request());
 a.equal(result.committed,true);a.equal(result.historyStatus,'pending');
 a.equal(c.counters.published,0);totals(f,90,2);
 const reopened=f.restart();a.equal((await reopened.resume()).historyStatus,'ready');
 a.equal(reopened.counters.published,0);a.equal((await sdk(reopened)).paidAmount,90);
});
test('Mientras el primer cobro conserva la guarda se rechaza el segundo sobre el saldo total',async t=>{
 const f=fixture(t),d=f.client({},{...f.session,uid:'v',sessionId:'B'});
 let blocked=false;
 const c=f.client({beforeBusiness:async()=>{
  await a.rejects(d.execute(request('two',180)),{code:'SV_HISTORY_REVIEW'});blocked=true;
 }});
 a.equal((await c.execute(request('one',180))).historyStatus,'ready');a.ok(blocked);
 await a.rejects(d.execute(request('two',180)));
 totals(f,200,1);a.equal(f.point('sisventas/pagos/two'),null);
});
test('Cambio durante las tres lecturas del detalle descarta el historial anterior',async t=>{
 const f=fixture(t),c=f.client(),d=f.client();
 await a.rejects(sdk(c,async()=>{await d.execute(request());}));
 totals(f,50,1);a.equal((await sdk(c)).paidAmount,50);
});
for(const [label,mutate] of Object.entries({
 sesion:f=>{f.session.sessionId='otra';},
 base:f=>{f.session.databaseId='otra';},
 actor:f=>{f.session.uid='v';},
 permiso:f=>f.mutate('sv_permisos/admin/acciones/cobranzas/registrar',false),
 perfil:f=>f.mutate('sv_chat_roles/u/activo',false),
 revision:f=>f.mutate('sv_permisos/admin/indiceRevision',2)
}))test('Cambio previo al commit de pago rechaza sin efectos por '+label,async t=>{
 const f=fixture(t),c=f.client({beforeBusiness:()=>mutate(f)});
 await a.rejects(c.execute(request()),{code:'SV_HISTORY_REVIEW'});
 totals(f,20,0);a.equal(f.point('sisventas/pagos/one'),null);
});
test('Reapertura con otro operador, base distinta, permiso perdido o recibo incompleto nunca publica',async t=>{
 const f=fixture(t),c=f.client({insidePublish:failed});
 a.equal((await c.execute(request())).historyStatus,'pending');
 const d=f.restart();
 a.deepEqual(await f.client({},{...f.session,uid:'v'}).resume(),{status:'none'});
 await a.rejects(f.client({},{...f.session,databaseId:'otra'}).resume());
 f.mutate('sv_permisos/admin/acciones/cobranzas/registrar',false);
 await a.rejects(d.resume());
 f.mutate('sv_permisos/admin/acciones/cobranzas/registrar',true);
 f.mutate('sv_labor_receipts/'+request().id+'/digest','0'.repeat(64));
 a.equal((await d.resume()).status,'unknown');
 a.equal(f.point(H.ROOT+'/coverage/sequence'),0);
 a.equal(f.count(),1);a.equal(f.point('sisventas/ventas/s/totalPagado'),50);
});
