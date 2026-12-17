'use strict';
// Synthetic SQLite provider only. This file is never imported by the application.
const a=require('node:assert/strict');
const {digest}=require('../../cotizador/labor-guard');
const Plan=require('../../cotizador/legacy-client-delete-plan-v4');

function installSchema(db){
 db.exec(`
  CREATE TABLE backup_clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1), instance TEXT NOT NULL,
   revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision>=0));
  INSERT INTO backup_clock VALUES(1,hex(randomblob(16)),0);
  CREATE TABLE delete_backups(id TEXT PRIMARY KEY REFERENCES requests(id), raw TEXT NOT NULL, seal TEXT NOT NULL);
  CREATE TABLE restore_receipts(id TEXT PRIMARY KEY REFERENCES delete_backups(id), body TEXT NOT NULL);
 `);
 for(const table of ['originals','derived'])for(const op of ['INSERT','UPDATE','DELETE']){
  db.exec('CREATE TRIGGER tick_'+table+'_'+op+' AFTER '+op+' ON '+table+
   ' BEGIN UPDATE backup_clock SET revision=revision+1 WHERE singleton=1; END');
 }
}
function clock(db){
 const row=db.prepare('SELECT instance,revision FROM backup_clock WHERE singleton=1').get();
 a.ok(row&&Number.isSafeInteger(row.revision));
 return {...row};
}
function capture(db,request,patch,prior){
 a.ok(db.isTransaction);
 const get=db.prepare('SELECT row FROM originals WHERE path=?');
 const removed=Object.keys(patch).sort().map(path=>[path,get.get(path).row]);
 return {schema:1,id:request.operationId,requestHash:digest(request),priorIndexes:digest(prior),removed};
}
function seal(db,backup,receipt,expected,projected){
 a.ok(db.isTransaction);
 const raw=JSON.stringify(backup);
 const body={...clock(db),receiptHash:digest(receipt),rawHash:digest(raw),
  afterSources:digest(expected),afterIndexes:digest(projected)};
 const text=JSON.stringify(body);
 db.prepare('INSERT INTO delete_backups VALUES(?,?,?)').run(backup.id,raw,text);
 return body;
}
const entry=(db,id)=>db.prepare('SELECT raw,seal FROM delete_backups WHERE id=?').get(id);
const terminal=(db,id)=>db.prepare('SELECT body FROM restore_receipts WHERE id=?').get(id);
function verify(db,id,backup,body){
 const row=entry(db,id);
 a.equal(row.raw,JSON.stringify(backup));
 a.equal(row.seal,JSON.stringify(body));
 a.deepEqual(clock(db),{instance:body.instance,revision:body.revision});
 a.equal(terminal(db,id),undefined);
}
const review=()=>Object.assign(Error('Revisá el respaldo del cliente.'),{code:'SV_CLIENT_RESTORE_REVIEW'});

// Only the trusted local host supplies current(). Explicit restoration is distinct
// from read-only resolution of the original delete and never accepts source rows.
function recovery({db,current,checkpoint=()=>{}}){
 const {readEntry,scope,snapshot,image,publish}=require('./client-delete-sqlite.cjs');
 function context(){
  const live=structuredClone(current());
  Plan.assertActor(live.actor);
  a.equal(live.databaseId,scope.databaseId);
  a.equal(live.cutId,scope.cutId);
  return live;
 }
 function evidence(input,live){
  a.deepEqual(Object.keys(input).sort(),['clientKey','operationId']);
  const {clientKey,operationId:id}=input;
  a.equal(typeof clientKey,'string');
  a.equal(typeof id,'string');
  const {request,receipt}=readEntry(db,{...live,clientKey});
  a.equal(request.operationId,id);
  a.equal(request.clientKey,clientKey);
  a.equal(receipt.committed,true);
  const {raw,seal:text}=entry(db,id);
  const body=JSON.parse(text),backup=JSON.parse(raw);
  a.equal(backup.schema,1);
  a.equal(backup.id,id);
  a.equal(backup.requestHash,digest(request));
  a.equal(backup.removed.length,receipt.count);
  a.equal(body.rawHash,digest(raw));
  a.equal(body.receiptHash,digest(receipt));
  a.equal(body.instance,clock(db).instance);
  const ack={operationId:id,clientKey,status:'restored',restored:true,count:receipt.count};
  const marker=JSON.stringify({...ack,sealHash:digest(text),requestHash:digest(request)});
  const done=terminal(db,id);
  if(done)a.equal(done.body,marker);
  return {request,receipt,body,backup,ack,marker,done:Boolean(done)};
 }
 function resolve(input){
  if(db.isTransaction)return {status:'unknown'};
  let locked=false;
  try{
   db.exec('BEGIN');
   locked=true;
   const live=context(),e=evidence(input,live);
   a.deepEqual(context(),live);
   db.exec('COMMIT');
   return e.done?e.ack:{status:'not-restored'};
  }catch{
   if(locked&&db.isTransaction)db.exec('ROLLBACK');
   return {status:'review'};
  }
 }
 async function restore(input){
  if(db.isTransaction)throw review();
  let locked=false,committed=false;
  try{
   const live=context(),ref=structuredClone(input);
   db.exec('BEGIN IMMEDIATE');
   locked=true;
   const e=evidence(ref,live);
   const {operationId:id}=ref;
   if(!e.done){
    verify(db,id,e.backup,e.body);
    a.equal(digest(snapshot(db).snapshot.originals),e.body.afterSources);
    a.equal(digest(image(db)),e.body.afterIndexes);
    checkpoint('locked');
    const insert=db.prepare('INSERT INTO originals(path,row) VALUES(?,?)');
    for(const [path,row] of e.backup.removed)a.equal(insert.run(path,row).changes,1);
    const before=snapshot(db).snapshot;
    a.equal(digest({actor:live.actor,snapshot:before}),e.request.sourceHash);
    const plan=Plan.prepare({actor:live.actor,snapshot:before,clientKey:ref.clientKey});
    a.deepEqual(Object.keys(plan.patch).sort(),e.backup.removed.map(([path])=>path));
    checkpoint('originals');
    const projected=await publish(db);
    a.equal(digest(projected),e.backup.priorIndexes);
    const restoredClock=clock(db);
    db.prepare('INSERT INTO restore_receipts VALUES(?,?)').run(id,e.marker);
    checkpoint('staged');
    a.deepEqual(clock(db),restoredClock);
    a.deepEqual(snapshot(db).snapshot,before);
    a.deepEqual(image(db),projected);
    a.deepEqual(evidence(ref,live),{...e,done:true});
   }
   a.deepEqual(context(),live);
   db.exec('COMMIT');
   committed=true;
   checkpoint('ack');
   a.deepEqual(context(),live);
   return e.ack;
  }catch{
   if(locked&&db.isTransaction)db.exec('ROLLBACK');
   if(committed)throw Object.assign(Error('Verificá la recuperación.'),{code:'SV_CLIENT_RESTORE_UNCONFIRMED'});
   throw review();
  }
 }
 return Object.freeze({resolve,restore});
}
module.exports={installSchema,capture,seal,verify,recovery};
