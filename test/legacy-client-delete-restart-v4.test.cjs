'use strict';
// Local provider experiment only. No route, remote DB, credentials or user data.
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {create,createRecovery}=require('../cotizador/legacy-client-delete-service-v4');
const {provider,seed,actor,scope,byID,initial,derive,image}=require('./helpers/client-delete-sqlite.cjs');
const filename='synthetic.sqlite';
async function apply(stop){
 const db=new DatabaseSync(filename);
 const service=create({provider:provider(db,point=>{
  if(point===stop)process.exit({second:72,staged:73,ack:74,derived:75}[point]);
 })});
 const handle=await service.prepare({clientKey:scope.clientKey});
 fs.writeFileSync(1,handle.operationId);
 await service.commit(handle);
 db.close();
}
// A fresh process has neither a proposal handle nor any write capability.
async function recover(){
 const db=new DatabaseSync(filename,{readOnly:true});
 try{
  let live={actor:{...actor},databaseId:scope.databaseId,cutId:scope.cutId},alter=()=>{};
  const service=createRecovery({current:()=>live,readEntry:({databaseId,cutId,clientKey})=>{
   const row=db.prepare("SELECT id FROM requests WHERE json_extract(body,'$.databaseId')=? AND json_extract(body,'$.cutId')=? AND json_extract(body,'$.clientKey')=?").get(databaseId,cutId,clientKey);
   if(!row)return null;
   const raw=byID(db,row.id),entry={request:JSON.parse(raw.request),receipt:JSON.parse(raw.receipt)};
   alter(entry);
   return entry;
  }});
  assert.deepEqual(Object.keys(service),['resolve']);
  const resolve=operationId=>service.resolve({clientKey:scope.clientKey,operationId});
  const first=await resolve(),id=first.operationId;
  const outcomes=[first.status,(await resolve(id)).status,(await resolve('other')).status];
  for(const k of Object.keys(scope)){
   alter=entry=>{entry.request[k]='different';};
   outcomes.push((await resolve(id)).status);
  }
  for(const change of [
   e=>{e.request.sourceHash='invalid';},
   e=>{e.receipt={...e.receipt,requestHash:'different'};},
   e=>{e.receipt={...e.receipt,operationId:'wrong'};},
   ()=>{live.actor.permissionRevision++;},
   ()=>{live.databaseId='changed';},
   ()=>{live.actor.canDeleteClient=false;}
  ]){
   const prior=structuredClone(live);
   alter=change;
   assert.deepEqual(await resolve(id),{status:'review'});
   live=prior;
  }
  fs.writeFileSync(1,JSON.stringify({id,outcomes}));
 }finally{db.close();}
}
if(process.argv[2]==='--fixture-commit'){
 apply(process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;});
}else if(process.argv[2]==='--fixture-read'){
 recover().catch(e=>{console.error(e);process.exitCode=1;});
}else{
 const test=require('node:test');
 for(const [stop,exit] of [['derived',75],['second',72],['staged',73],['ack',74],['normal',0]]){
  test('client delete persistent same ID after restart: '+stop,async t=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-client-ack-'));
   t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
   const file=path.join(dir,filename);
   const open=async fn=>{const db=new DatabaseSync(file);try{return await fn(db);}finally{db.close();}};
   await open(seed);
   function child(args,status){
    const p=spawnSync(process.execPath,[__filename,...args],{cwd:dir,encoding:'utf8',timeout:10000});
    assert.equal(p.status,status,p.stderr);return p.stdout;
   }
   const id=child(['--fixture-commit',stop],exit);
   assert.match(id,/^[0-9a-f-]{36}$/);
   const committed=stop==='ack'||stop==='normal';
   // Open normally once for SQLite crash recovery of an interrupted journal.
   await open(async db=>{
    assert.deepEqual(image(db),await derive(db));
    assert.equal(db.prepare('SELECT count(*) n FROM requests').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,Number(committed));
    const data=Object.fromEntries(db.prepare('SELECT * FROM originals').all().map(r=>[r.path,JSON.parse(r.row)]));
    assert.deepEqual(data,committed?{'sisventas/clientes/other':initial['sisventas/clientes/other']}:initial);
    if(committed)assert.equal(JSON.parse(byID(db,id).receipt).count,5);
   });
   const before=fs.readFileSync(file),expected=committed?'committed':'unknown';
   const recovered=JSON.parse(child(['--fixture-read'],0));
   assert.equal(recovered.id,id);
   assert.deepEqual(recovered.outcomes,[expected,expected,'unknown','review','review','review','review','review']);
   assert.deepEqual(fs.readFileSync(file),before);
  });
 }
}
