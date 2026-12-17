'use strict';
// Laboratorio local V4, exclusivamente con cortes ficticios. No se monta en HTTP.
// Una revisión guarda la intención, nunca un parche suministrado por el solicitante.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('./labor-guard');
const Plan=require('./local-admin-delete-plan-v4');
const {check}=Plan;
const uuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
function exact(value){
 const copy=JSON.parse(JSON.stringify(value));
 check(same(value,copy),'json');return copy;
}
function proof(value){return {...value,hash:digest(value)};}
function checked(row){
 check(row,'missing');
 const {hash,...value}=JSON.parse(row.body);
 check(hash===digest(value),'integrity');
 return {...value,hash};
}
function atomic(db,fn){
 db.exec('BEGIN IMMEDIATE');
 try{
  const result=fn();
  check(!result?.then,'async-transaction');
  db.exec('COMMIT');return result;
 }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
}
async function open({directory,authority,seed,settlementEvidence,checkpoint=()=>{}}){
 check(typeof authority==='function'&&typeof directory==='string'&&path.isAbsolute(directory),'host');
 const actor=()=>Plan.rights(authority());
 const file=path.join(directory,'v4-synthetic.sqlite');
 const backups=path.join(directory,'backups');
 let initial;
 if(seed!==undefined){
  check(seed.kind==='v4-fictional'&&actor().role==='admin','synthetic');
  const raw=exact(seed.originals);
  initial={databaseId:randomUUID(),cutId:randomUUID(),raw,views:await Plan.project(raw)};
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  fs.mkdirSync(backups,{mode:0o700});
  fs.closeSync(fs.openSync(file,'wx',0o600));
 }
 check(fs.lstatSync(file).isFile()&&fs.lstatSync(backups).isDirectory(),'storage');
 const db=new DatabaseSync(file);
 const get=(table,id)=>checked(db.prepare('SELECT body FROM '+table+' WHERE id=?').get(id));
 const head=()=>checked(db.prepare('SELECT body FROM cuts ORDER BY seq DESC LIMIT 1').get());
 const insert=(table,id,row)=>db.prepare('INSERT INTO '+table+'(id,body) VALUES(?,?)').run(id,JSON.stringify(proof(row)));
 try{
  db.exec('PRAGMA busy_timeout=2500; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON');
  if(initial)atomic(db,()=>{
   db.exec(`CREATE TABLE cuts(seq INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,body TEXT NOT NULL);
    CREATE TABLE reviews(id TEXT PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE receipts(id TEXT PRIMARY KEY REFERENCES reviews(id),body TEXT NOT NULL);
    CREATE TABLE restores(id TEXT PRIMARY KEY REFERENCES receipts(id),body TEXT NOT NULL);
    PRAGMA user_version=41927;`);
   for(const table of ['cuts','reviews','receipts','restores'])for(const action of ['UPDATE','DELETE'])
    db.exec("CREATE TRIGGER lock_"+table+"_"+action+" BEFORE "+action+" ON "+table+" BEGIN SELECT RAISE(ABORT,'append only'); END");
   insert('cuts',initial.cutId,initial);
  });
  check(db.prepare('PRAGMA user_version').get().user_version===41927,'schema');
  actor();
  // También admite reabrir un laboratorio creado antes de incorporar cancelaciones.
  db.exec(`CREATE TABLE IF NOT EXISTS cancellations(id TEXT PRIMARY KEY REFERENCES reviews(id),body TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS lock_cancellations_UPDATE BEFORE UPDATE ON cancellations BEGIN SELECT RAISE(ABORT,'append only'); END;
   CREATE TRIGGER IF NOT EXISTS lock_cancellations_DELETE BEFORE DELETE ON cancellations BEGIN SELECT RAISE(ABORT,'append only'); END;`);
 }catch(e){db.close();throw e;}
 let databaseId,vault;
 try{
 databaseId=head().databaseId;
 const vaultFile=path.join(backups,'vault.sqlite');
 if(!initial)check(fs.lstatSync(vaultFile).isFile(),'vault');
 vault=new DatabaseSync(vaultFile);
 vault.exec('PRAGMA busy_timeout=2500; PRAGMA synchronous=FULL');
 if(initial)vault.exec(`CREATE TABLE backups(id TEXT PRIMARY KEY,body TEXT NOT NULL);
  CREATE TRIGGER no_change BEFORE UPDATE ON backups BEGIN SELECT RAISE(ABORT,'append only'); END;
  CREATE TRIGGER no_remove BEFORE DELETE ON backups BEGIN SELECT RAISE(ABORT,'append only'); END;`);
 }catch(e){vault?.close();db.close();throw e;}
 function current(){
  const cut=head();
  check(cut.databaseId===databaseId&&uuid(cut.cutId),'database');return cut;
 }
 function authorizeSettlement(expected){
  const rights=authority(),profile=Plan.rights(rights);
  check((!expected||same(expected,profile))&&profile.canDeleteSale&&profile.canDeleteOT,'settlement-authority');
  check(rights.canReverseStock===true&&rights.canReversePurchase===true&&rights.canReversePayment===true,'settlement-authority');
 }
 function freshProof(review){
  authorizeSettlement(review.actor);
  check(typeof settlementEvidence==='function','settlement-provider');
  const proof=settlementEvidence(review.target.saleKey,context(get('cuts',review.cutId)));
  check(proof&&same(proof,review.settlement),'settlement-changed');
 }
 function authorize(review){
  check(review.databaseId===databaseId&&same(actor(),review.actor),'authority');
 }
 function reviewOf(id){
  check(uuid(id),'operation');
  const review=get('reviews',id);
  if(review.settlement)authorizeSettlement(review.actor);
  check(review.id===id,'identity');authorize(review);return review;
 }
 function verifyBackup(review){
  const record=checked(vault.prepare('SELECT body FROM backups WHERE id=?').get(review.id));
  check(record.reviewHash===review.hash&&record.id===review.id&&record.databaseId===databaseId&&
   record.cutId===review.cutId&&record.sourceHash===review.sourceHash&&
   same(record.settlement,review.settlement)&&same(record.raw,get('cuts',review.cutId).raw),'backup');
  return record;
 }
 function writeBackup(review,source){
  const data=proof({databaseId,cutId:source.cutId,id:review.id,reviewHash:review.hash,sourceHash:source.hash,...(review.settlement?{settlement:review.settlement}:{}),raw:source.raw});
  atomic(vault,()=>{
   vault.prepare('INSERT INTO backups VALUES(?,?) ON CONFLICT(id) DO NOTHING').run(review.id,JSON.stringify(data));
   checkpoint('backup-staged');
  });
  return verifyBackup(review);
 }
 const has=(table,id)=>!!db.prepare('SELECT 1 FROM '+table+' WHERE id=?').get(id);
 function resolve(id){
  const review=reviewOf(id);
  if(has('cancellations',id)){
   const cancellation=get('cancellations',id);
   check(!has('receipts',id)&&cancellation.id===id&&cancellation.reviewHash===review.hash,'cancelled');
   return {id,status:'cancelled'};
  }
  if(!has('receipts',id))return {id,status:current().hash===review.sourceHash?'prepared':'stale'};
  const receipt=get('receipts',id),source=get('cuts',review.cutId),after=get('cuts',receipt.cutId);
  check(receipt.id===id&&receipt.reviewHash===review.hash&&receipt.sourceHash===source.hash&&
   source.hash===review.sourceHash&&after.hash===receipt.resultHash&&after.parent===source.hash&&
   after.databaseId===databaseId&&after.operation===id&&receipt.backupHash===verifyBackup(review).hash,'receipt');
  if(has('restores',id)){
   const restoration=get('restores',id),restored=get('cuts',restoration.cutId);
   check(restoration.receiptHash===receipt.hash&&restoration.resultHash===restored.hash&&
    restored.parent===after.hash&&same(restored.raw,source.raw)&&same(restored.views,source.views),'restoration');
   return {id,status:'restored',receipt,restoration};
  }
  return {id,status:'committed',receipt};
 }
 async function plan(source,operation){
  authorize(operation);
  if(operation.settlement){
   freshProof(operation);
   const data=await require('./f8-reconciliation-trial-v4').compensation(source,operation,operation.settlement);
   authorize(operation);freshProof(operation);
   return data;
  }
  const data=await Plan.build({raw:source.raw,actor:operation.actor,operation,databaseId,cutId:source.cutId});
  authorize(operation);
  return data;
 }
 async function prepare(target,{reverseSales=[]}={}){
  return prepareReview(target,reverseSales);
 }
 function context(source){
  return Object.freeze({databaseId,cutId:source.cutId,sourceHash:digest(source.raw)});
 }
 function recoverF8(saleKey){
  authorizeSettlement();
  const profile=actor();
  // Una propuesta posterior que quedó obsoleta nunca oculta un acuse confirmado.
  const rows=db.prepare(`SELECT r.id FROM reviews r LEFT JOIN receipts c ON c.id=r.id
   WHERE json_extract(r.body,'$.settlement.saleKey')=? AND json_extract(r.body,'$.actor.uid')=?
    AND json_extract(r.body,'$.actor.permissionRevision')=?
   ORDER BY (c.id IS NOT NULL) DESC,r.rowid DESC`).all(saleKey,profile.uid,profile.permissionRevision);
  return rows.map(({id})=>{
   const r=reviewOf(id);
   check(r.settlement&&r.target.saleKey===saleKey,'settlement-review');
   return {id,reviewHash:r.hash,status:resolve(id).status};
  });
 }
 function settlementTicket(ticket){
  const r=reviewOf(ticket.id);
  check(r.settlement&&r.hash===ticket.reviewHash,'settlement-review');
 }
 async function prepareF8(saleKey){
  check(typeof settlementEvidence==='function'&&typeof saleKey==='string','settlement-provider');
  authorizeSettlement();
  const evidence=settlementEvidence(saleKey,context(current()));
  check(evidence&&typeof evidence==='object','settlement-evidence');
  return prepareReview({scope:'venta',saleKey},[],exact(evidence));
 }
 async function prepareReview(target,reverseSales,settlement){
  const source=current();
  const operation={id:randomUUID(),at:Date.now(),databaseId,cutId:source.cutId,sourceHash:source.hash,
   actor:actor(),target:exact(target),reverseSales:exact(reverseSales),...(settlement?{settlement}:{})};
  const {counts,stock,patch,archive}=await plan(source,operation);
  const review={...operation,counts,stock,planHash:digest(patch)};
  return atomic(db,()=>{
   authorize(review);check(current().hash===source.hash,'stale');
   if(review.settlement)freshProof(review);
   insert('reviews',review.id,review);
   return {id:review.id,reviewHash:digest(review),target:review.target,reverseSales:review.reverseSales,counts,stock,...(archive?{archive}:{})};
  });
 }
 function status({id,reviewHash}){
  check(reviewOf(id).hash===reviewHash,'confirmation');
  return resolve(id);
 }
 function archiveF8(ticket){
  authorizeSettlement();
  const result=status(ticket),review=reviewOf(ticket.id);
  check(review.settlement&&result.status==='committed','settlement-unconfirmed');
  const {settlement}=verifyBackup(review);
  check(digest(settlement)===result.receipt.archive.proofHash,'settlement-archive');
  return settlement;
 }
 function cancel({id,reviewHash}){
  return atomic(db,()=>{
   const previous=status({id,reviewHash});
   if(previous.status!=='prepared')return previous;
   const review=reviewOf(id);
   insert('cancellations',id,{id,reviewHash,actor:review.actor.uid,at:Date.now()});
   return status({id,reviewHash});
  });
 }
 async function confirm({id,reviewHash}){
  const review=reviewOf(id);
  check(review.hash===reviewHash,'confirmation');
  const previous=resolve(id);
  if(previous.status!=='prepared')return previous;
  const source=current();
  check(source.hash===review.sourceHash,'stale');
  const data=await plan(source,review);
  check(digest(data.patch)===review.planHash&&same(data.counts,review.counts)&&same(data.stock,review.stock),'changed-plan');
  const backup=writeBackup(review,source);
  checkpoint('backup');
  const changes={...data.patch,...data.finish(backup)};
  const raw=Plan.apply(source.raw,changes),views=await Plan.project(raw);
  const next={databaseId,cutId:randomUUID(),parent:source.hash,operation:id,raw,views};
  checkpoint('planned');
  atomic(db,()=>{
   authorize(review);
   if(has('receipts',id)||has('cancellations',id))return;
   check(current().hash===source.hash&&same(reviewOf(id),review),'stale');
   check(verifyBackup(review).hash===backup.hash,'backup');
   if(review.settlement){
    freshProof(review);
    db.exec('CREATE TABLE IF NOT EXISTS f8_used(id TEXT PRIMARY KEY,operation TEXT NOT NULL REFERENCES reviews(id))');
    const use=db.prepare('INSERT INTO f8_used VALUES(?,?)');
    for(const field of ['recovery','supplier','refund'])use.run(review.settlement[field].id,id);
   }
   insert('cuts',next.cutId,next);
   checkpoint('staged');
   const saved=get('cuts',next.cutId);
   check(same(saved,proof(next)),'write');
   insert('receipts',id,{id,at:Date.now(),actor:review.actor.uid,reviewHash,target:review.target,
    ...(data.archive?{archive:data.archive}:{}),
    sourceHash:source.hash,resultHash:saved.hash,backupHash:backup.hash,cutId:next.cutId,
    paths:Object.keys(changes).sort(),counts:review.counts,stock:review.stock,reverseSales:review.reverseSales});
   checkpoint('receipt');
   if(review.settlement)freshProof(review);
   check(verifyBackup(review).hash===backup.hash,'backup');
   authorize(review);
  });
  checkpoint('committed');
  return resolve(id);
 }
 async function restore({id,receiptHash}){
  const review=reviewOf(id),result=resolve(id);
  check(!review.settlement,'settlement-physical');
  check(result.receipt&&result.receipt.hash===receiptHash,'restore-confirmation');
  if(result.status==='restored')return result;
  const backup=verifyBackup(review),views=await Plan.project(backup.raw);
  const original=get('cuts',review.cutId);
  check(same(views,original.views),'restore-projections');
  atomic(db,()=>{
   authorize(review);
   if(has('restores',id))return;
   check(current().hash===result.receipt.resultHash&&verifyBackup(review).hash===backup.hash,'restore-stale');
   const next={databaseId,cutId:randomUUID(),parent:result.receipt.resultHash,restoredFrom:id,raw:backup.raw,views};
   insert('cuts',next.cutId,next);
   insert('restores',id,{id,at:Date.now(),actor:review.actor.uid,cutId:next.cutId,receiptHash,resultHash:digest(next)});
   checkpoint('restore-staged');authorize(review);
  });
  checkpoint('restored');
  return resolve(id);
 }
 function inspect(){
  const access=actor();check(access.canDeleteClient&&access.canDeleteSale&&access.canDeleteOT,'inspection');
  return current();
 }
 return Object.freeze({databaseId,prepare,...(settlementEvidence?{prepareF8,archiveF8,recoverF8,settlementTicket}:{}),confirm,cancel,status,resolve,restore,inspect,close:()=>{if(vault.isOpen)vault.close();if(db.isOpen)db.close();}});
}
module.exports=Object.freeze({open,roots:Plan.roots});
