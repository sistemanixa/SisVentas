'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {start,path,sku}=require('./helpers/ot-minimal-http.cjs');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
function metrics(events){
 const out={};
 for(const e of events)for(const key of [e.phase+'-'+e.leg,e.leg,'total']){
  const row=out[key]??={calls:0,sent:0,received:0,request:0,response:0,bytes:0};
  row.calls++;
  for(const field of ['sent','received','request','response'])row[field]+=e[field];
  row.bytes+=e.request+e.response;
 }
 return out;
}
test('HTTP loopback · mismo plan y coste de ambos tramos',async t=>{
 const [full,mini]=await Promise.all([start(t,false),start(t,true)]);
 for(const f of [full,mini]){
  a.equal(Buffer.byteLength(JSON.stringify(get(f.state,path))),1403315);
  await f.prepare();
  a.equal((await f.save()).status,'committed');
  a.equal(f.commits,1);a.equal(f.posts,1);
  a.equal(get(f.state,sku).general,10);
  a.equal(f.pending.size,0);
  a.ok(f.events.every(e=>e.status===200&&e.request>e.sent&&e.response>e.received));
 }
 a.deepEqual(mini.plan,full.plan);
 a.deepEqual(mini.state,full.state);
 a.doesNotMatch(JSON.stringify(mini.projection),/adjunto|notas|firma|foto/);
 const base=metrics(full.events),candidate=metrics(mini.events);
 t.diagnostic(JSON.stringify({base,candidate,old:Object.keys(mini.plan.preconditions).length,targets:Object.keys(mini.plan.patch).length}));
 a.ok(candidate.client.bytes<base.client.bytes);
 a.equal(mini.events.filter(e=>e.leg==='provider'&&e.received===1403315).length,2);
 a.equal((await mini.replay()).status,409);a.equal(mini.commits,1);
});
for(const [name,change] of Object.entries({
 absentId:f=>f.alter=body=>delete body.id,foreignId:f=>f.alter=body=>body.id='other',
 suppliedPatch:f=>f.alter=body=>body.intent.patch={},wrongDatabase:f=>f.alter=body=>body.databaseURL='other',
 expired:f=>f.clock+=5000,actor:f=>f.epoch++,revoked:f=>f.revoked=true,
 permission:f=>set(f.state,'sv_permisos/admin/acciones/ot/entregarMateriales',false),
 photo:f=>set(f.state,path+'/notasTecnico/0/foto','B'+get(f.state,path+'/notasTecnico/0/foto').slice(1)),
 attachment:f=>set(f.state,path+'/adjuntos',null),order:f=>set(f.state,path+'/_svListRevision',6),
 sale:f=>set(f.state,'sisventas/ventas/sale',null),stock:f=>set(f.state,path+'/stockFlowRevision',3),
 missing:f=>set(f.state,path,null),denied:f=>f.deny=path,
 cut:f=>set(f.state,'sisventas/config/stockFlow/cutId','new')
}))test('HTTP loopback · sin evidencia vigente '+name,async t=>{
 const f=await start(t,true);
 await f.prepare();change(f);
 const previous=structuredClone(f.state);
 await a.rejects(f.save,{code:name==='cut'?'SV_STOCK_NOT_READY':'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.attempts,0);a.equal(f.commits,0);a.deepEqual(f.state,previous);
});
for(const mode of ['photo','expired'])test('HTTP loopback · carrera al aplicar '+mode,async t=>{
 const f=await start(t,true);
 await f.prepare();
 let changed;
 f.beforeApply=()=>{
  if(mode==='photo')set(f.state,path+'/notasTecnico/0/foto','posterior');
  else f.clock+=5000;
  changed=structuredClone(f.state);
 };
 await a.rejects(f.save,{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.attempts,1);a.equal(f.commits,0);a.deepEqual(f.state,changed);
});
test('HTTP loopback · sin autorización inicial no se entrega la proyección',async t=>{
 const f=await start(t,true);f.deny=path;
 await a.rejects(f.prepare);
 a.equal(f.projection,undefined);a.equal(f.posts,0);
});
test('HTTP loopback · ACK perdido y consulta sin reenviar',async t=>{
 const f=await start(t,true);f.lost=true;
 await f.prepare();
 await a.rejects(f.save,{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.pending.size,1);
 const saved=structuredClone(f.state);
 a.equal((await f.resolve()).status,'committed');
 a.equal((await f.resolve()).status,'none');
 a.equal(f.commits,1);a.equal(f.posts,1);a.deepEqual(f.state,saved);
 const ack=metrics(f.events.filter(e=>e.phase==='resolve')).total;
 a.equal(ack.calls,2);
 t.diagnostic(JSON.stringify({ack}));
});
