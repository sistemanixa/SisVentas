'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {actor,scope,seed,snapshot,image,publish}=require('./helpers/client-delete-sqlite.cjs');
const {bridge}=require('./helpers/client-delete-bridge.cjs');
const review={code:'SV_CLIENT_DELETE_REVIEW'},unknown={code:'SV_CLIENT_DELETE_UNCONFIRMED'};
const input={clientKey:'old'};
const ref=({operationId,clientKey})=>({operationId,clientKey});
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-bridge-')),file=path.join(dir,'case.sqlite');
 const connections=[];
 t.after(()=>{for(const db of connections)db.close();fs.rmSync(dir,{recursive:true,force:true});});
 function open(){const db=new DatabaseSync(file);connections.push(db);return db;}
 const db=open();
 await seed(db);
 const live={databaseId:scope.databaseId,cutId:scope.cutId,actor:{...actor},epoch:1};
 const current=()=>live;
 function port(checkpoint){return bridge({db:open(),current,checkpoint});}
 const counts=()=>['requests','receipts'].map(name=>db.prepare('SELECT count(*) n FROM '+name).get().n);
 const data=()=>[snapshot(db),image(db)];
 return {db,live,port,counts,data};
}
test('serializable reference, lost ACK, reload, retry uses only receipt',async t=>{
 const f=await fixture(t);
 let commits=0;
 const p=f.port(point=>{if(point==='ack'){commits++;throw Error('lost');}});
 const h=JSON.parse(JSON.stringify(await p.prepare(input))),id=ref(h);
 a.deepEqual(Object.keys(h).sort(),['clientKey','counts','operationId']);
 a.deepEqual(h.counts,{clientes:1,ventas:1,pagos:1,ordenes_trabajo:1,presupuestos:1});
 await a.rejects(p.confirm(id),unknown);
 await a.rejects(p.confirm(id),review);
 const after=f.data(),fresh=f.port();
 await a.rejects(fresh.confirm(id),review);
 for(const q of [input,id,id])a.deepEqual(await fresh.resolve(q),{...id,status:'committed',committed:true});
 a.equal(commits,1);a.deepEqual(f.counts(),[1,1]);a.deepEqual(f.data(),after);
});
test('two administrators cannot exchange confirmations or recover each other',async t=>{
 const f=await fixture(t),one=f.port(),id=ref(await one.prepare(input));
 f.live.actor.uid='adminTwo';
 const two=f.port();
 await a.rejects(two.confirm(id),review);
 await a.rejects(one.confirm(id),review);
 a.deepEqual(f.counts(),[0,0]);
 const own=ref(await two.prepare(input));
 await a.rejects(two.confirm({...own,uid:'adminTwo'}),review);
 a.equal((await two.confirm(own)).committed,true);
 f.live.actor.uid=actor.uid;
 a.deepEqual(await f.port().resolve(input),{status:'review'});
 a.deepEqual(f.counts(),[1,1]);
});
test('concurrent confirmation on independent connections reserves one intent',async t=>{
 const f=await fixture(t),ports=[f.port(),f.port()];
 const ids=await Promise.all(ports.map(async p=>ref(await p.prepare(input))));
 const results=await Promise.allSettled(ports.map((p,i)=>p.confirm(ids[i])));
 a.equal(results.filter(r=>r.value?.committed).length,1);
 a.equal(results.filter(r=>r.reason?.code===review.code).length,1);
 a.deepEqual(f.counts(),[1,1]);
});
test('normalized conflicting aliases and display IDs cannot select another record',async t=>{
 const f=await fixture(t),p=f.port();
 f.db.exec('BEGIN IMMEDIATE');
 const update=f.db.prepare('UPDATE originals SET row=? WHERE path=?');
 update.run(JSON.stringify({id:'007',nombre:'A'}),'sisventas/clientes/old');
 update.run(JSON.stringify({id:7,nombre:'B'}),'sisventas/clientes/other');
 await publish(f.db);f.db.exec('COMMIT');
 const before=f.data();
 await a.rejects(p.prepare({clientKey:'007'}),review);
 await a.rejects(p.prepare(input),{...review,reason:'client-alias'});
 a.deepEqual(f.data(),before);a.deepEqual(f.counts(),[0,0]);
});
for(const change of [c=>c.actor.permissionRevision++,c=>c.actor.uid='two',c=>c.databaseId='second',c=>c.cutId='newCut',c=>c.epoch++])
 test('context change before SQL commit rolls back '+change,async t=>{
  const f=await fixture(t),old=structuredClone(f.live),before=f.data();
  const p=f.port(point=>{if(point==='staged')change(f.live);});
  const id=ref(await p.prepare(input));
  await a.rejects(p.confirm(id),unknown);
  a.deepEqual(f.data(),before);a.deepEqual(f.counts(),[1,0]);
  Object.assign(f.live,old);
  const next=f.port();
  a.deepEqual(await next.resolve(input),{operationId:id.operationId,status:'unknown'});
  await a.rejects(next.prepare(input),review);
  await a.rejects(next.confirm(id),review);
  a.deepEqual(f.counts(),[1,0]);
 });
test('account switch after publication hides success until original actor resolves',async t=>{
 const f=await fixture(t),p=f.port(point=>{if(point==='ack')f.live.actor.uid='two';});
 const id=ref(await p.prepare(input));
 await a.rejects(p.confirm(id),{...unknown,operationId:id.operationId});
 a.deepEqual(await f.port().resolve(input),{status:'review'});
 f.live.actor.uid=actor.uid;
 a.deepEqual(await f.port().resolve(input),{...id,status:'committed',committed:true});
 a.deepEqual(f.counts(),[1,1]);
});
test('administrative staff, impersonation and revoked delete cannot prepare',async t=>{
 const f=await fixture(t);
 for(const denied of [{role:'administrativo'},{impersonating:true},{canDeleteClient:false}]){
  f.live.actor={...actor,...denied};
  a.throws(()=>f.port(),review);
 }
 a.deepEqual(f.counts(),[0,0]);
});
