'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {DatabaseSync,backup}=require('node:sqlite');
const {join,dirname}=require('node:path');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {buckets}=require('./helpers/oc-blocks-operator.cjs');
const unused=()=>require('node:crypto').generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'});
function sql(file,fn){
 const db=new DatabaseSync(file);
 try{return fn(db);}finally{db.close();}
}
function events(file){
 return sql(file,db=>db.prepare('SELECT count(*) AS n FROM audit').get().n);
}
function invoke(input,status=0,error){
 const r=spawnSync(process.execPath,[require.resolve('./helpers/f2-v2-exit.cjs')],{
  input:JSON.stringify(input),encoding:'utf8',windowsHide:true});
 a.equal(r.signal,null);
 a.equal(r.status,status,r.stderr);
 if(error){a.match(r.stderr,error);a.equal(r.stdout,'');return;}
 const out=JSON.parse(r.stdout);
 a.notEqual(out.pid,process.pid);
 return out;
}
test('V2 real process exit before/after SQLite decision, restart with public pins and independent restore',async t=>{
 const x=await fixture(t,{async setup(initial){
  await setup(initial);
  for(const p of buckets)set(initial,p+'/foreign/k','x'.repeat(10000));
 }});
 const results=[];
 for(const optimized of [false,true]){
  const file=join(dirname(x.file),optimized?'distinct.sqlite':'control.sqlite');
  const source=new DatabaseSync(x.file,{readOnly:true});
  try{await backup(source,file);}finally{source.close();}
  sql(file,db=>{
   db.exec('PRAGMA journal_mode=WAL;CREATE TABLE audit(domain TEXT)');
   for(const table of ['oc_data','oc_ack'])for(const action of ['INSERT','UPDATE','DELETE']){
    db.exec("CREATE TRIGGER log_"+table+"_"+action+" AFTER "+action+" ON "+table+" BEGIN INSERT INTO audit VALUES('"+table+"'); END");
   }
  });
  const pins={receipt:unused(),annul:unused()},stats={},actor=x.current();
  const common={file,orderKey:x.orderKey,sessionId:x.sessionId,actor};
  const query=purpose=>({...common,pins,purpose,mode:'read'});
  for(const purpose of ['receipt','annul']){
   const id=purpose+'01',start=events(file);
   const cut=invoke({...common,optimized,purpose,mode:'before'},75);
   a.equal(events(file),start);
   pins[purpose]=cut.key;
   invoke(query(purpose),1,/missing/);
   const issued=invoke({...common,optimized,purpose,mode:'after'},76);
   const end=events(file);
   a.ok(end>start);
   invoke(query(purpose),1,/proof/);
   pins[purpose]=issued.key;
   const input=query(purpose);
   invoke({...input,actor:{...actor,uid:'other'}},1,/actor/);
   invoke({...input,mode:'rotate'},1,/session/);
   invoke({...input,sessionId:'demo-changed123'},1,/protocol/);
   const recovered=invoke(input);
   a.notEqual(recovered.pid,issued.pid);
   a.equal(recovered.previous,issued.previous);
   a.equal(recovered.id,id);
   a.equal(recovered.cost,purpose==='receipt'?40:44);
   a.equal(recovered.stock,purpose==='receipt'?0:2);
   a.equal(recovered.reads,8);
   a.equal(events(file),end);
   stats[purpose]={events:end-start,reads:recovered.reads,targets:issued.destinations};
   const db=require('./helpers/oc-integral-sqlite.cjs').open(file);
   try{
    a.equal(db.count(),purpose==='receipt'?4:5);
    a.equal(db.point('sisventas/ventas/s/costoTotal'),purpose==='receipt'?44:40);
    a.equal(db.point('sisventas/ventas/s/totalPagado'),100);
    a.equal(db.point('sisventas/inventario_operativo/p0/general'),purpose==='receipt'?2:0);
    a.equal(db.one(id).frameHash,recovered.frameHash);
    a.equal(db.point('sv_labor_guard'),null);
   }finally{db.close();}
   if(purpose==='receipt')stats.first=recovered;
  }
  const end=events(file);
  const {pid,...again}=invoke(query('receipt'));
  const {pid:first,...prior}=stats.first;
  a.deepEqual(again,prior);
  a.equal(events(file),end);
  // Sólo la copia negativa cambia de revisión. La base de ensayo queda intacta.
  const stale=file+'.stale';
  const snapshot=new DatabaseSync(file,{readOnly:true});
  try{await backup(snapshot,stale);}finally{snapshot.close();}
  const peer=require('./helpers/oc-integral-sqlite.cjs').open(stale);
  try{
   const path='sv_permisos/admin/indiceRevision',revision=peer.point(path);
   a.ok(Number.isSafeInteger(revision));
   peer.mutate(path,revision+1);
  }finally{peer.close();}
  const mark=events(stale);
  for(const purpose of ['receipt','annul']){
   invoke({...query(purpose),file:stale},1,/authority sv_permisos/);
  }
  a.equal(events(stale),mark);
  a.equal(events(file),end);
  delete stats.first;
  results.push(stats);
 }
 t.diagnostic(JSON.stringify(results));
 a.deepEqual(results[0],results[1]);
});
