'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {open,base}=require('./helpers/oc-integral-sqlite.cjs');
const {local}=require('./helpers/oc-durable-client.cjs');
const {fixture}=require('./purchase-order-sale-projection.test.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {initialize}=require('./helpers/sale-payment-history-sqlite.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const Provider=require('../cotizador/purchase-receipt-conditional-provider-v4');
const F=require('../cotizador/sale-financial-dependencies-model');
const H=require('../cotizador/sale-payment-history-projection');
const I=require('../cotizador/payment-membership-index');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Session=require('../js/core/v4/receipt-annul-session');
const Joint=require('../js/core/v4/receipt-joint');
const Operational=require('../js/core/operational-read-model');
const V2=require('./helpers/oc-history-successor-v2.cjs');
const flag=H.ROOT+'/current/sale/complete';
const session='demo-pagos123',cutId='fixture-cut',orderKey='order';
const actor={uid:'actor',claims:{uid:'actor',svAccessVersion:8}};
const cashier={uid:'u',claims:{uid:'u',name:'Operador ficticio'}};
const payment=(id='second')=>({id:'payment-local-'+id,kind:'registrar',
 opciones:{grupoPago:'group_'+id,montoTotal:30,solicitudes:[{ventaFbKey:'sale',pagoKey:id,monto:30,pago:{fecha:'2026-12-14'}}]}});
async function setup(t){
 const src=await fixture({partialTrial:true}),tree=src.state;
 for(const c of src.changes){
  const [,domain,key]=c.path.split('/');
  if(domain==='ventas')continue;
  const summaries=tree.sisventas.compras_resumen??={};
  (summaries[domain]??={})[key]=Operational.summary(domain,c.before);
 }
 tree.sisventas.config={stockFlow:{schema:1,ready:true,cutId}};
 tree.sv_chat_roles={actor:{activo:true,rol:'administrativo'}};
 tree.sv_permisos={administrativo:{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},
  acciones:{ordenes:{registrarRecepcion:true,anularRecepcion:true}}}};
 tree.sv_access_resets={actor:{version:8}};
 tree.sv_purchase_protocol={config:{schema:2,approvalSchema:2,ready:true,paymentHistorySession:session}};
 await install(tree);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-f6-')),file=path.join(dir,'business.sqlite');
 let db,store,client;
 t.after(()=>{client?.close();store?.close();db?.close();fs.rmSync(dir,{recursive:true,force:true});});
 const instance=initialize(file,tree);
 const options={current:true,lose:false,legacy:false};
 const request={orderKey,expectedRevision:2,lines:[{...src.lines[0],quantity:2,unitCost:12}]};
 let port,legacy,api,sends=0,intent;
 function restart(first=false){
  client?.close();store?.close();db?.close();
  db=open(file);store=Store.open(file,base);client=local(dir,first);
  const trial={...store,atomic:fn=>{
   options.before?.(db);
   const result=store.atomic(tx=>fn({...tx,insert(row){tx.insert(row);options.inside?.(row,tx);}}));
   options.after?.();
   return result;
  }};
  const deps={Adapter,Projection,Joint,coordinatedSession:session,databaseId:base,cutId,store:trial,
   current:()=>options.current,authenticatedActor:async()=>actor};
  legacy=Provider.create(deps);
  api=V2.create({...deps,instance,cashier:()=>options.cashier||cashier});
  port=options.legacy?legacy:api;
 }
 restart(true);
 async function step(kind,action){
  const op=kind+'01',current=()=>options.current;
  let proof;
  async function send(body){
   a.equal(action,'submit');sends++;
   intent=JSON.parse(JSON.stringify(body));
   const ack=await port.send(kind,intent);
   if(options.lose)throw Error('Respuesta perdida tras COMMIT');
   return ack;
  }
  async function readFresh(p){
   if(action==='submit')return db.point(p);
   proof??=await port.evidence(kind,orderKey,op);
   return proof.readFresh(p);
  }
  const storage={...client.pendingStorage,removeItem:k=>action==='resolve'?
   proof.clear(()=>client.pendingStorage.removeItem(k)):client.pendingStorage.removeItem(k)};
  const common={databaseId:base,cutId,current,capture:()=>actor,operationId:()=>op,readFresh};
  if(kind==='receipt'){
   const bridge=Joint.client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current,actor,cutId});
   const adapter=Adapter.create({...common,...bridge,canReceive:current,pendingStorage:storage,projectSale:Projection.create()});
   return action==='submit'?adapter.commit(await adapter.prepare(request)):adapter.resolve(orderKey);
  }
  const ui=Session.create({...common,storage,sendIntent:send});
  if(action==='resolve')return ui.resolve(orderKey);
  const order=db.point('sisventas/ordenes/'+orderKey);
  return ui.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{
   kind:'incorrect-entry',reason:'Ingreso erróneo de ensayo',receiptIds:order.recepciones.map(e=>e.id),
   quantities:request.lines.map(({index,quantity})=>({index,quantity})),custody:'none-affected',priorEffect:'not-reversed'}});
 }
 return {step,restart,options,get api(){return api;},get db(){return db;},get legacy(){return legacy;},
  get pending(){return client.pending();},get sends(){return sends;},get intent(){return intent;}};
}

for(const kind of ['receipt','annul'])for(const action of ['renew','pay','renew-pay']){
 test(kind+' pierde la respuesta, '+action+' y recuperación tras reiniciar',async t=>{
  const f=await setup(t),id=kind+'01';
  if(kind==='annul'){
   a.equal((await f.step('receipt','submit')).status,'committed');
   a.equal(f.api.renew('receipt01'),'renewed');
  }
  f.options.lose=true;
  const submitted=await f.step(kind,'submit').catch(e=>({error:e.message}));
  a.notEqual(submitted?.status,'committed');
  const ack=f.db.one(id);
  a.equal(ack?.committed,true,JSON.stringify(submitted));
  a.equal(ack.historyV2.schema,2);
  a.equal(f.db.point(flag),false);
  a.equal(JSON.parse(f.pending).operationId,id);
  const pending=f.pending,sent=f.sends,original=f.db.load();
  f.restart();
  if(action==='renew'){
   a.equal(f.api.renew(id),'renewed');
   a.equal(f.api.renew(id),'current');
  }else{
   if(action==='renew-pay')a.equal(f.api.renew(id),'renewed');
   const result=await f.api.pay(id,payment());
   a.equal(result.committed,true);
   a.equal(f.db.point('sisventas/ventas/sale/totalPagado'),65);
   a.equal(f.db.point('sisventas/pagos/second/monto'),30);
   a.equal(f.db.point(I.COVERAGE_PATH+'/sequence'),1);
  }
  const after=f.db.load();
  a.equal(f.db.point(flag),true);
  const prior=f.db.one('history:v2:1:'+id);
  a.equal(prior.schema,2);
  a.equal(prior.parent,F.digest(ack));
  if(action==='renew-pay')a.equal(f.db.one('history:v2:2:'+id).parent,F.digest(prior));
  a.equal(f.db.point(H.ROOT+'/records/sale/paymentHistory/paidAmount'),action!=='renew'?65:35);
  a.equal(f.db.point('sisventas/ventas/sale/costoTotal'),kind==='receipt'?24:14);
  a.equal(f.db.point('sisventas/inventario_operativo/product/general'),kind==='receipt'?12:10);
  a.equal(f.db.point('sisventas/ventas/sale/comisionTotal'),8);
  a.equal(f.db.point('sisventas/ventas/sale/total'),100);
  a.equal(f.db.point('sisventas/pagos/pay/monto'),35);
  a.deepEqual(after.sisventas.ordenes,original.sisventas.ordenes);
  a.deepEqual(after.sisventas.inventario_operativo,original.sisventas.inventario_operativo);
  a.deepEqual(f.db.one(id),ack);
  f.restart();
  a.equal(f.pending,pending);
  await a.rejects(f.legacy.evidence(kind,orderKey,id));
  a.equal((await f.api.send(kind,f.intent)).status,'replay');
  await a.rejects(f.api.send(kind,{...f.intent,orderKey:'other'}));
  const result=await f.step(kind,'resolve');
  a.equal(result.status,'committed',JSON.stringify(result));
  a.equal(f.pending,undefined);
  a.equal((await f.step(kind,'resolve')).status,'none');
  a.equal(f.sends,sent);
  if(action!=='renew'){
   a.deepEqual(await f.api.pay(id,payment()),{committed:true,replayed:true});
   await a.rejects(f.api.pay(id,payment('other')));
  }
  a.deepEqual(f.db.load(),after);
 });
}

async function lost(t,kind='receipt',legacy=false){
 const f=await setup(t);
 f.options.legacy=legacy;
 f.restart();
 if(kind==='annul'){
  a.equal((await f.step('receipt','submit')).status,'committed');
  if(!legacy)f.api.renew('receipt01');
 }
 f.options.lose=true;
 const out=await f.step(kind,'submit').catch(e=>({error:e.code||e.message}));
 a.notEqual(out?.status,'committed');
 a.equal(f.db.one(kind+'01')?.committed,true);
 a.equal(JSON.parse(f.pending).operationId,kind+'01');
 f.options.legacy=false;f.restart();
 return f;
}
for(const kind of ['receipt','annul'])test(kind+' exige la cadena completa y rechaza alteraciones posteriores',async t=>{
 const f=await lost(t,kind),id=kind+'01',pending=f.pending;
 const ack=f.db.one(id),count=f.sends;
 const mutate=async(p,v)=>{
  const old=f.db.point(p);
  a.notDeepEqual(old,v,p);
  f.db.mutate(p,v);
  const tree=f.db.load(),rows=f.db.count();
  await a.rejects(f.api.evidence(kind,orderKey,id),p);
  await a.rejects(f.api.send(kind,f.intent),p);
  a.deepEqual(f.db.load(),tree);
  a.equal(f.db.count(),rows);
  a.equal(f.pending,pending);
  a.equal(f.sends,count);
  f.db.mutate(p,old);
 };
 await mutate(flag,true);
 f.db.mutate(flag,true);
 a.throws(()=>f.api.renew(id));
 await a.rejects(f.api.pay(id,payment()));
 f.db.mutate(flag,false);
 const stock='sisventas/inventario_operativo/product/general';
 const old=f.db.point(stock);
 f.db.mutate(stock,99);
 a.throws(()=>f.api.renew(id));
 await a.rejects(f.api.pay(id,payment()));
 f.db.mutate(stock,old);
 a.equal(f.api.renew(id),'renewed');
 await f.api.pay(id,payment());
 f.restart();
 for(const [p,v] of [[stock,90],[flag,false],['sisventas/ventas/sale/costoTotal',78],
  ['sisventas/ventas/sale/totalPagado',83],['sisventas/pagos/second/monto',61],
  ['sv_labor_receipts/payment-local-second/fence','otro'],['sisventas/ordenes/order/estado','otro'],
  ['sv_permisos/administrativo/acciones/ordenes/'+(kind==='receipt'?'registrarRecepcion':'anularRecepcion'),false],
  ['sv_access_resets/actor/required',true],['sisventas/config/stockFlow/cutId','nuevo'],
  ['sv_purchase_receipt_origins/v1/receipt01',null],[H.ROOT+'/records/sale/paymentHistory/paidAmount',100],
  ['sv_client_history/v1/state/revision',92],[F.ROOT+'/coverage/revision',92],
  [I.COVERAGE_PATH+'/sequence',92],['localPaymentLab/databaseId','other'],
  ['sv_purchase_protocol/config/paymentHistorySession','demo-another']])await mutate(p,v);
 if(ack.retained?.length)await mutate(ack.retained[0],{otro:true});
 const proof=await f.api.evidence(kind,orderKey,id);
 await a.rejects(proof.readFresh('sisventas/pagos/second'));
 let removed=0;
 f.db.mutate(stock,98);
 a.throws(()=>proof.clear(()=>{removed++;}));
 a.equal(removed,0);
 const out=await f.step(kind,'resolve').catch(()=>null);
 a.notEqual(out?.status,'committed');
 a.equal(f.pending,pending);
 f.db.mutate(stock,old);
 a.equal((await f.step(kind,'resolve')).status,'committed');
 a.equal(f.sends,count);
});
test('V1 no obtiene sucesores retrospectivos. Su emisor verifica el estado exacto de siempre',async t=>{
 const f=await lost(t,'receipt',true);
 const id='receipt01',tree=f.db.load();
 a.equal(f.db.one(id).historyV2,undefined);
 await f.legacy.evidence('receipt',orderKey,id);
 a.throws(()=>f.api.renew(id));
 await a.rejects(f.api.pay(id,payment()));
 await a.rejects(f.api.evidence('receipt',orderKey,id));
 a.deepEqual(f.db.load(),tree);
 f.db.mutate(flag,true);
 await a.rejects(f.legacy.evidence('receipt',orderKey,id));
 a.equal(f.db.count(),1);
});
test('Revocación y otro cobro concurrente conservan el pendiente sin emitir una segunda operación',async t=>{
 const f=await lost(t),id='receipt01',remaining=f.pending;
 f.db.mutate('sv_permisos/admin/acciones/cobranzas/registrar',false);
 a.throws(()=>f.api.renew(id));
 await a.rejects(f.api.pay(id,payment()));
 a.equal(f.db.count(),1);
 f.db.mutate('sv_permisos/admin/acciones/cobranzas/registrar',true);
 f.options.before=db=>{delete f.options.before;db.mutate('sv_permisos/admin/indiceRevision',2);};
 await a.rejects(f.api.pay(id,payment()));
 a.equal(f.db.point(flag),false);
 a.equal(f.db.count(),1);
 f.db.mutate('sv_permisos/admin/indiceRevision',1);
 const race=await Promise.allSettled([f.api.pay(id,payment()),f.api.pay(id,payment('other'))]);
 a.equal(race.filter(v=>v.status==='fulfilled'&&v.value.committed).length,1);
 a.equal(f.db.count(),3);
 a.equal(f.db.point('sisventas/ventas/sale/totalPagado'),65);
 a.equal(f.pending,remaining);
 f.restart();
 a.equal((await f.step('receipt','resolve')).status,'committed');
 a.equal(f.sends,1);
});
test('Rollback del sucesor y pérdida de respuesta al cobrar conservan una sola imputación',async t=>{
 const f=await lost(t),id='receipt01',tree=f.db.load();
 let hit=0;
 f.options.inside=row=>{if(row.schema===2){hit++;throw Error('interrupción dentro de SQLite');}};
 await a.rejects(f.api.pay(id,payment()),/interrupción/);
 a.equal(hit,1);
 f.restart();
 a.deepEqual(f.db.load(),tree);
 a.equal(f.db.count(),1);
 delete f.options.inside;
 f.options.after=()=>{delete f.options.after;throw Error('respuesta perdida');};
 await a.rejects(f.api.pay(id,payment()),/respuesta perdida/);
 f.restart();
 const saved=f.db.load();
 a.equal(f.db.count(),3);
 a.equal(f.db.point('sisventas/ventas/sale/totalPagado'),65);
 a.deepEqual(await f.api.pay(id,payment()),{committed:true,replayed:true});
 const other=payment();other.opciones.solicitudes[0].monto=10;
 await a.rejects(f.api.pay(id,other));
 a.equal((await f.step('receipt','resolve')).status,'committed');
 a.deepEqual(f.db.load(),saved);
});
test('El cierre se invalida si entre lectura y limpieza avanza una revisión, incluso legítima',async t=>{
 const f=await lost(t),id='receipt01',pending=f.pending;
 const proof=await f.api.evidence('receipt',orderKey,id);
 f.api.renew(id);
 let cleared=false;
 a.throws(()=>proof.clear(()=>{cleared=true;}));
 a.equal(cleared,false);
 a.equal(f.pending,pending);
 const next=await f.api.evidence('receipt',orderKey,id);
 f.options.current=false;
 await a.rejects(next.readFresh('sisventas/ordenes/order'));
 a.throws(()=>next.clear(()=>{cleared=true;}));
 a.equal(cleared,false);
 f.options.current=true;
 a.equal((await f.step('receipt','resolve')).status,'committed');
 a.equal(f.sends,1);
});

test('La primera orden no blanquea un historial incompleto, de otro ciclo o con importe alterado',async t=>{
 for(const [p,v] of [[flag,false],[H.ROOT+'/current/sale/conversionId','otro'],[H.ROOT+'/records/sale/paymentHistory/paidAmount',77]]){
  const f=await setup(t);
  f.db.mutate(p,v);
  const before=f.db.load();
  const result=await f.step('receipt','submit').catch(()=>null);
  a.notEqual(result?.status,'committed');
  a.equal(f.db.count(),0);
  a.deepEqual(f.db.load(),before);
 }
});
test('Un sucesor no explica un cambio de coste inyectado antes de emitir la constancia',async t=>{
 const f=await lost(t);
 const tree=f.db.load();
 let hit=0;
 f.options.inside=(row,tx)=>{
  if(row.kind==='registrar'){hit++;tx.write('sisventas/ventas/sale/costoTotal',999);}
 };
 await a.rejects(f.api.pay('receipt01',payment()));
 a.equal(hit,1);
 a.deepEqual(f.db.load(),tree);
 a.equal(f.db.count(),1);
});
