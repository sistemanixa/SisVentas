'use strict';
// Local provider experiment only. No route, remote DB, credentials or user data.
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {create}=require('../cotizador/legacy-client-delete-service-v4');
const {roots}=require('../cotizador/legacy-client-delete-plan-v4');
const actor={uid:'fixtureAdmin',role:'admin',impersonating:false,canDeleteClient:true,permissionRevision:4};
const scope={databaseId:'fixtureDB',cutId:'fixtureCut',clientKey:'old',uid:actor.uid};
const filename='synthetic.sqlite';
const hash=object=>createHash('sha256').update(JSON.stringify(object)).digest('hex');
const initial={
 'sisventas/clientes/old':{nombre:'Cliente de prueba'},'sisventas/clientes/other':{nombre:'Otro'},
 'sisventas/ventas/v':{clienteKey:'old',total:25},'sisventas/pagos/p':{ventaKey:'v',monto:25},
 'sisventas/ordenes_trabajo/ot':{ventaKey:'v'},'sisventas/presupuestos/b':{clienteKey:'old',total:14}
};
function seed(db){
 db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE originals(path TEXT PRIMARY KEY, row TEXT NOT NULL); CREATE TABLE requests(id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE receipts(id TEXT PRIMARY KEY REFERENCES requests(id), body TEXT NOT NULL)');
 const insert=db.prepare('INSERT INTO originals VALUES(?,?)');
 for(const [p,row] of Object.entries(initial))insert.run(p,JSON.stringify(row));
}
function snapshot(db){
 const originals=Object.fromEntries(roots.map(r=>[r,{}]));
 for(const {path:p,row} of db.prepare('SELECT * FROM originals ORDER BY path').all()){
  const i=p.lastIndexOf('/');
  originals[p.slice(0,i)][p.slice(i+1)]=JSON.parse(row);
 }
 return {actor:{...actor},snapshot:{databaseId:scope.databaseId,cutId:scope.cutId,exhaustive:true,originals}};
}
const byID=(db,id)=>db.prepare('SELECT requests.body AS request, receipts.body AS receipt FROM requests LEFT JOIN receipts USING(id) WHERE requests.id=?').get(id);
async function apply(stop){
 const db=new DatabaseSync(filename);
 db.exec('PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON');
 const service=create({provider:{
  inspect:()=>snapshot(db),
  conditionalCommit({operationId,clientKey,decide}){
   db.exec('BEGIN IMMEDIATE');
   try{
    const entry=byID(db,operationId);
    assert.ok(entry&&!entry.receipt);
    const request=JSON.parse(entry.request),state=snapshot(db);
    assert.deepEqual(request,{...scope,operationId,clientKey,sourceHash:hash(state)});
    const patch=decide(state);
    const remove=db.prepare('DELETE FROM originals WHERE path=?');
    let count=0;
    for(const [p,v] of Object.entries(patch)){
     assert.equal(v,null);assert.equal(remove.run(p).changes,1);
     if(++count===2&&stop==='second')process.exit(72);
    }
    const ack={operationId,clientKey,status:'committed',committed:true};
    db.prepare('INSERT INTO receipts VALUES(?,?)').run(operationId,JSON.stringify({...ack,count,requestHash:hash(request)}));
    if(stop==='staged')process.exit(73);
    db.exec('COMMIT');
    if(stop==='ack')process.exit(74);
    return ack;
   }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
  }
 }});
 const handle=await service.prepare({clientKey:scope.clientKey});
 const request={...scope,operationId:handle.operationId,sourceHash:hash(snapshot(db))};
 db.prepare('INSERT INTO requests VALUES(?,?)').run(handle.operationId,JSON.stringify(request));
 fs.writeFileSync(1,handle.operationId);
 await service.commit(handle);
 db.close();
}
// A fresh process has neither a proposal handle nor any write capability.
function resolve(id,context){
 const db=new DatabaseSync(filename,{readOnly:true});
 try{
  const entry=byID(db,id);
  if(!entry)return 'unknown';
  const req=JSON.parse(entry.request);
  if(req.operationId!==id||Object.keys(scope).some(k=>context[k]!==req[k]))return 'review';
  if(!entry.receipt)return 'unknown';
  const ack=JSON.parse(entry.receipt);
  return ack.operationId===id&&ack.clientKey===context.clientKey&&ack.requestHash===hash(req)&&
    ack.status==='committed'&&ack.committed===true?'committed':'review';
 }finally{db.close();}
}
if(process.argv[2]==='--fixture-commit'){
 apply(process.argv[3]).catch(e=>{console.error(e);process.exitCode=1;});
}else if(process.argv[2]==='--fixture-read'){
 const reader=new DatabaseSync(filename,{readOnly:true});
 const pending=reader.prepare('SELECT id FROM requests').all();
 reader.close();
 assert.equal(pending.length,1);
 const id=pending[0].id;
 const outcomes=[resolve(id,scope),resolve(id,scope),resolve('other',scope)];
 for(const k of Object.keys(scope))outcomes.push(resolve(id,{...scope,[k]:'different'}));
 fs.writeFileSync(1,JSON.stringify({id,outcomes}));
}else{
 const test=require('node:test');
 for(const [stop,exit] of [['second',72],['staged',73],['ack',74],['normal',0]]){
  test('client delete persistent same ID after restart: '+stop,t=>{
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-client-ack-'));
   t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
   const file=path.join(dir,filename);
   const open=fn=>{const db=new DatabaseSync(file);try{return fn(db);}finally{db.close();}};
   open(seed);
   function child(args,status){
    const p=spawnSync(process.execPath,[__filename,...args],{cwd:dir,encoding:'utf8',timeout:10000});
    assert.equal(p.status,status,p.stderr);return p.stdout;
   }
   const id=child(['--fixture-commit',stop],exit);
   assert.match(id,/^[0-9a-f-]{36}$/);
   const committed=stop==='ack'||stop==='normal';
   // Open normally once for SQLite crash recovery of an interrupted journal.
   open(db=>{
    assert.equal(db.prepare('SELECT count(*) n FROM requests').get().n,1);
    assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,Number(committed));
    const data=Object.fromEntries(db.prepare('SELECT * FROM originals').all().map(r=>[r.path,JSON.parse(r.row)]));
    assert.deepEqual(data,committed?{'sisventas/clientes/other':initial['sisventas/clientes/other']}:initial);
    if(committed)assert.equal(JSON.parse(byID(db,id).receipt).count,5);
   });
   const before=fs.readFileSync(file),expected=committed?'committed':'unknown';
   const recovered=JSON.parse(child(['--fixture-read'],0));
   assert.equal(recovered.id,id);
   assert.deepEqual(recovered.outcomes,[expected,expected,'unknown','review','review','review','review']);
   assert.deepEqual(fs.readFileSync(file),before);
  });
 }
}
