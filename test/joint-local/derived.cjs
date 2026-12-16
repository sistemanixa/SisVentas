'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const {capture}=require('../helpers/v4-oc-plan-measure.fixture.cjs');
const {get,set,fixture}=require('../helpers/purchase-order-receipt-persistence.fixture.cjs');
const {open}=require('./store.cjs');
const Consumer=require('../../cotizador/purchase-receipt-internal-consumer-v4');
const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const Joint=require('../../js/core/v4/receipt-joint');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function files(t){
 const parent=fs.realpathSync(os.tmpdir()),dir=fs.mkdtempSync(path.join(parent,'sv-joint-deriv-'));
 const names=['rows','baseline'].map(n=>path.join(dir,n+'.sqlite'));
 const stat=fs.lstatSync(dir,{bigint:true});
 t.after(()=>{
  const current=fs.lstatSync(dir,{bigint:true});
  a.ok(current.isDirectory()&&stat.ino===current.ino&&stat.dev===current.dev);
  a.equal(path.dirname(fs.realpathSync(dir)),parent);
  for(const name of names)for(const suffix of ['','-wal','-shm','-journal']){
   const f=name+suffix,item=fs.lstatSync(f,{throwIfNoEntry:false});
   if(!item)continue;
   a.ok(item.isFile());fs.unlinkSync(f);
  }
  fs.rmdirSync(dir);a.ok(!fs.existsSync(dir));
 });
 return names;
}
async function linked(before,drivers,reader){
 const src=await require('../purchase-order-sale-projection.test.cjs').fixture(),f=await fixture();
 const readFresh=reader||(async k=>get(before,k)),now=()=>200;
 const consumer=Consumer.create({Adapter,Projection,Joint,readFresh,now,conditionalDriver:drivers,
  authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}})});
 const port=Joint.client(body=>consumer.confirm(body)).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,readFresh,now,projectSale:Projection.create()});
 return adapter.commit(await adapter.prepare({orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines}));
}
test('Joint linked: destination-level snapshot and transactional predicates',async t=>{
 const [rowFile,baseFile]=files(t);
 const {before,plan}=await capture('linked');
 const keys=Object.keys(plan.patch),old=Object.keys(plan.preconditions);
 const parents=keys.filter(k=>old.some(p=>k.startsWith(p+'/')));
 const gaps=keys.filter(k=>!old.includes(k)&&!parents.includes(k));
 const pages=gaps.filter(p=>p.startsWith('sv_commercial_pages/'));
 const refs=gaps.filter(p=>p.startsWith('sv_sale_delete_relations/'));
 a.deepEqual([old.length,keys.length,parents.length,pages.length,refs.length],[41,54,5,16,14]);
 // Phase 3 characterization: deleting one child while its coverage is unchanged.
 const baseline=open(baseFile,before);baseline.close();
 for(const k of [...gaps,...parents]){
  const tree=structuredClone(before);set(tree,k,null);
  const db=open(baseFile);
  try{
   const run=linked(before,{commit:r=>{
    const other=new DatabaseSync(baseFile);
    try{other.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(tree));}finally{other.close();}
    return db.commit(r,()=>200);
   },resolve:q=>db.resolve(q)},db.readFresh);
   if(parents.includes(k)){await a.rejects(run);a.equal(db.count(),0);a.deepEqual(db.snapshot(),tree);}
   else{a.equal((await run).status,'committed');a.deepEqual(get(db.snapshot(),k),plan.patch[k]);a.notEqual(plan.patch[k],null);}
  }finally{db.close();}
  const reset=new DatabaseSync(baseFile);try{reset.exec('DELETE FROM ack');reset.prepare('UPDATE fixture SET body=? WHERE id=1').run(JSON.stringify(before));}finally{reset.close();}
 }

 // SQLite models nonoverlapping logical records. Seed fixture outside measured path.
 const domain=[...old,...gaps];
 a.ok(domain.every(k=>!domain.some(p=>k.startsWith(p+'/'))));
 const db=new DatabaseSync(rowFile);
 db.exec('PRAGMA journal_mode=WAL; CREATE TABLE dest(k TEXT PRIMARY KEY,v TEXT NOT NULL);CREATE TABLE ack(id TEXT PRIMARY KEY,v TEXT NOT NULL);');
 const write=db.prepare('INSERT OR REPLACE INTO dest VALUES(?,?)'),del=db.prepare('DELETE FROM dest WHERE k=?');
 const put=(k,v)=>v===null?del.run(k):write.run(k,JSON.stringify(v));
 for(const k of domain)put(k,get(before,k));
 const snapshot=new DatabaseSync(rowFile,{readOnly:true});
 const read=c=>{const q=c.prepare('SELECT v FROM dest WHERE k=?');return k=>JSON.parse(q.get(k)?.v??'null');};
 const atStart=read(snapshot),atApply=read(db);
 try{
  snapshot.exec('BEGIN');
  // Pin on an input already needed by Joint, including when destinations are unknown.
  const pin='sisventas/ordenes/order';
  a.deepEqual(atStart(pin),get(before,pin));
  let request,probes=0;
  const ack=id=>JSON.parse(db.prepare('SELECT v FROM ack WHERE id=?').get(id)?.v??'null');
  const guard=r=>{
   const witness=Object.keys(r.patch).filter(k=>!Object.keys(r.preconditions).some(p=>k===p||k.startsWith(p+'/'))).map(k=>[k,atStart(k)]);
   a.equal(witness.length,30);
   db.exec('BEGIN IMMEDIATE');
   try{
    for(const [k,v] of [...Object.entries(r.preconditions),...witness]){
     probes++;
     if(!same(v,atApply(k)))throw Object.assign(Error('conflict'),{code:'SV_OC_RECEIPT_CONFLICT'});
    }
    const changes=new Map();
    for(const [k,v] of Object.entries(r.patch)){
     const parent=old.find(p=>k.startsWith(p+'/'));
     if(!parent){changes.set(k,v);continue;}
     if(!changes.has(parent))changes.set(parent,structuredClone(r.preconditions[parent]));
     set(changes.get(parent),k.slice(parent.length+1),v);
    }
    for(const [k,v]of changes)put(k,v);
    const {operationId,actorUid,cutId,fingerprint}=r;
    const result={committed:true,operationId,actorUid,cutId,fingerprint};
    db.prepare('INSERT INTO ack VALUES(?,?)').run(operationId,JSON.stringify(result));
    a.ok(r.startedAt<=200&&200<r.expiresAt);
    db.exec('COMMIT');return result;
   }catch(e){db.exec('ROLLBACK');throw e;}
  };
  const result=await linked(before,{commit:r=>{
   request=r;
   a.deepEqual(r.patch,plan.patch);a.deepEqual(r.preconditions,plan.preconditions);
   for(const k of [...gaps,...parents]){
    const parent=old.find(p=>k.startsWith(p+'/'))||k;
    const tree=structuredClone(before);set(tree,k,null);
    put(parent,get(tree,parent));
    a.deepEqual(atStart(parent),get(before,parent));
    a.throws(()=>guard(r),{code:'SV_OC_RECEIPT_CONFLICT'});
    for(const key of domain)a.deepEqual(atApply(key),get(tree,key));
    a.equal(ack(r.operationId),null);
    put(parent,get(before,parent));
   }
   probes=0;return guard(r);
  },resolve:q=>ack(q.operationId)},async k=>{a.ok(domain.includes(k),k);return atStart(k);});
  a.equal(result.status,'committed');a.equal(probes,71);
  const expected=structuredClone(before);for(const [k,v]of Object.entries(plan.patch))set(expected,k,v);
  for(const k of domain)a.deepEqual(atApply(k),get(expected,k));
  a.equal(ack(request.operationId).fingerprint,request.fingerprint);
  t.diagnostic(JSON.stringify({old:old.length,writes:keys.length,parents:parents.length,pages:pages.length,relations:refs.length,bytes:Buffer.byteLength(JSON.stringify(gaps.map(k=>[k,atStart(k)]))),probes}));
 }finally{snapshot.close();db.close();}
});
