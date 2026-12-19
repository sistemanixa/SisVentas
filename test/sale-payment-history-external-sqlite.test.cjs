'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {initialize,connect}=require('./helpers/sale-payment-history-sqlite.cjs');
const {open}=require('./helpers/oc-integral-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
const marker=H.ROOT+'/current/sale/complete';
const undo={id:'annul-local-pay',kind:'anular',ventaKey:'sale',pagoKey:'pay',motivo:'Prueba cruzada'};
async function setup(t){
 const {before}=await capture('linked'),{request}=await fixture();
 await install(before);
 request.orderKey='order';request.expectedRevision=2;
 Object.assign(request.lines[0],{expectedItem:before.sisventas.ordenes.order.items[0],quantity:2,unitCost:12});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-pay-oc-')),file=path.join(dir,'business.sqlite');
 const clients=[];
 t.after(()=>{
  for(const c of clients)c.close();
  for(const name of ['business','client'])for(const ext of ['','-wal','-shm','-journal'])
   fs.rmSync(path.join(dir,name+'.sqlite'+ext),{force:true});
  fs.rmdirSync(dir);
 });
 const databaseId=initialize(file,before),session={databaseId,uid:'u',sessionId:'A',permissionRevision:1};
 local(dir,true).close();
 const db=open(file);clients.push(db);
 function client(hooks){
  const c=connect(file,()=>session,hooks);clients.push(c);return c;
 }
 function step(kind,action='submit',cutAt){
  const p=spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{
   cwd:dir,input:JSON.stringify({kind,action,request,op:kind+'01',cutAt}),encoding:'utf8'});
  const out=p.stdout?JSON.parse(p.stdout):null;
  a.equal(p.status,cutAt==='after'?72:0,p.stderr+JSON.stringify(out));
  if(!cutAt){
   a.equal(out.sends,action==='submit'?1:0);
   a.equal(out.result?.status,'committed',JSON.stringify(out));
  }
 }
 return {client,step,db,session};
}
test('Recepción entre cálculo y publicación de un pago no permite reabrir un marcador retirado',async t=>{
 const {client,db,step}=await setup(t);
 let received=false;
 const c=client({beforePublish(){
  step('receipt','submit','after');
  a.equal(db.point(marker),false);
  a.ok(db.one('receipt01').targets.includes(marker));
  received=true;
 }});
 const result=await c.execute(undo);
 a.equal(result.committed,true);a.ok(received);
 a.equal(result.historyStatus,'pending');
 a.equal(c.counters.published,0);
 a.equal(db.point(marker),false);
 a.equal(db.point('sisventas/ventas/sale/costoTotal'),24);
 a.equal(db.point('sisventas/ventas/sale/totalPagado'),0);
 a.throws(()=>c.readPoint(H.ROOT+'/records/sale'));
 step('receipt','resolve');
 a.equal(db.count(),2);
});

test('Recepción con acuse perdido durante la anulación de pago gana sin perder costo ni registrar pago parcial',async t=>{
 const {client,db,step}=await setup(t);
 const c=client({beforeBusiness(){step('receipt','submit','after');}});
 await a.rejects(c.execute(undo),{code:'SV_HISTORY_REVIEW'});
 a.equal(db.point('sv_labor_guard'),null);
 a.equal(db.point('sv_labor_receipts/'+undo.id),null);
 a.equal(db.point('sisventas/ventas/sale/costoTotal'),24);
 a.equal(db.point('sisventas/pagos/pay/anulado'),null);
 a.equal(db.point('sisventas/pagos/pay/monto'),100);
 a.equal(db.point(I.COVERAGE_PATH+'/sequence'),0);
 a.equal(db.count(),1);
 a.deepEqual(await c.resume(),{status:'none'});
 step('receipt','resolve');
 a.equal(db.point(marker),false);
});
test('Una revisión de OC retirada no se rehabilita por un recibo anterior de Cobros, tampoco tras reabrir',async t=>{
 const {client,db,step,session}=await setup(t);
 const c=client();
 a.equal((await c.execute(undo)).historyStatus,'ready');
 a.equal(c.readPoint(H.ROOT+'/records/sale').paymentHistory.paidAmount,0);
 for(const kind of ['receipt','annul']){
  step(kind,'submit','after');
  session.sessionId+='R';
  const reopened=client();
  const before=db.load();
  a.equal((await reopened.resume()).historyStatus,'pending');
  a.equal(db.point(marker),false);
  a.deepEqual(reopened.counters,{commands:0,business:0,published:0});
  a.throws(()=>reopened.readPoint(H.ROOT+'/current/sale'));
  a.deepEqual(db.load(),before);
  step(kind,'resolve');
  a.equal(db.point('sisventas/ventas/sale/costoTotal'),kind==='receipt'?24:14);
  a.equal(db.point('sisventas/ventas/sale/totalPagado'),0);
  a.equal(db.point('sisventas/pagos/pay/anulado'),true);
 }
 a.equal(db.count(),3);
});
test('Dos solicitudes independientes de recuperación compiten por una sola publicación',async t=>{
 const {client,db}=await setup(t);
 const first=client({insidePublish(){throw Error('Interrumpido');}});
 a.equal((await first.execute(undo)).historyStatus,'pending');
 const left=client(),right=client();
 const both=await Promise.all([left.resume(),right.resume()]);
 a.ok(both.every(r=>r.committed===true));
 a.ok(both.some(r=>r.historyStatus==='ready'));
 a.equal(left.counters.published+right.counters.published,1);
 a.equal(db.point(H.ROOT+'/coverage/revision'),2);
 a.equal(db.count(),1);
});
