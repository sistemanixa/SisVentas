'use strict';
// Test-owned WAL observer. Counts committed SQLite row changes, not Firebase events.
const test=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const F4=require('./helpers/f4-point.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {meter}=require('./helpers/point-store-meter.cjs');

test('F2/F4 · lector independiente sólo observa índices y comprobantes tras la decisión',async t=>{
 let opts,api,observer,ticket;
 const calls=meter(),storeFactory=calls.storeFactory;
 let cursor=0;
 const report={};
 function stage(name,acks){
  const rows=observer.prepare('SELECT seq,domain FROM events WHERE seq>? ORDER BY seq').all(cursor);
  cursor=rows.at(-1)?.seq??cursor;
  const counts={};
  for(const {domain} of rows)counts[domain]=(counts[domain]||0)+1;
  a.equal(counts.ack||0,acks);
  report[name]=counts;
  return counts;
 }
 try{
  const x=await fixture(t,{setup,storeFactory,preparationFactory:storeFactory,
   async afterSeed({file,initial,current,sessionId}){
    opts={file,kind:'v4-fictional',initial:structuredClone(initial),storeFactory,
     session:()=>({uid:current().uid,authUid:current().uid,sessionId,accessVersion:current().svAccessVersion}),
     readOC:id=>x.readOC(id)};
    await F4.install(opts);
    observer=new DatabaseSync(file);
    observer.exec("CREATE TABLE events(seq INTEGER PRIMARY KEY, domain TEXT NOT NULL);"+
     "CREATE TRIGGER observe_ack AFTER INSERT ON oc_ack BEGIN INSERT INTO events(domain) VALUES('ack'); END;");
    for(const [action,row] of [['INSERT','NEW'],['DELETE','OLD'],['UPDATE','NEW']]){
     observer.exec('CREATE TRIGGER observe_'+action+' AFTER '+action+' ON oc_data BEGIN '+
      "INSERT INTO events(domain) VALUES(substr("+row+".path,1,instr("+row+".path||'/','/')-1)); END;");
    }
    observer.exec('PRAGMA query_only=ON');
   }});
  stage('orders',3);
  api=F4.open(opts);
  await api.refreshPrepared();
  const stale=api.preview();
  stage('preview',0);
  await x.receive();
  stage('receive',1);
  a.throws(()=>api.confirm(stale));
  a.deepEqual(stage('conflict',0),{});
  await api.refreshPrepared({receiptId:'receipt01'});
  ticket=api.preview();
  stage('refresh',0);
  api.close();
  let atCommit=0;
  api=F4.open({...opts,checkpoint(name){
   if(name!=='staged')return;
   atCommit++;
   a.deepEqual(stage('uncommitted',0),{});
   a.equal(observer.prepare('SELECT count(*) n FROM oc_ack').get().n,4);
   throw Error('planned rollback');
  }});
  a.throws(()=>api.confirm(ticket),/planned rollback/);
  a.equal(atCommit,1);
  a.deepEqual(stage('rollback',0),{});
  api.close();
  api=F4.open(opts);
  const ack=api.confirm(ticket);
  stage('group',1);
  await x.annul();
  stage('annul',1);
  a.deepEqual(api.resolve(ticket),ack);
  for(const k of ['receipt','annul'])a.equal(x.recover(k).committed,true);
  a.deepEqual(stage('resolve',0),{});
  const start=calls.report().length;
  await new Promise(resolve=>setTimeout(resolve,250));
  a.equal(calls.report().length,start);
  a.deepEqual(stage('idle',0),{});
  a.equal(x.db.count(),6);
  for(const stage of [report.orders,report.receive,report.annul]){
   for(const domain of ['sv_commercial_pages','sv_sale_financial_dependencies','sv_sale_delete_relations','sv_sale_payment_history']){
    a.ok(stage[domain]>0,domain);
   }
  }
  a.ok(report.group.sv_client_accounts>0);
  a.deepEqual(Object.keys(report.group).sort(),['_local_f4','ack','sisventas','sv_client_accounts','sv_labor_receipts']);
  t.diagnostic(JSON.stringify(report));
 }finally{api?.close();observer?.close();}
});
