'use strict';
// Controlled synthetic stores only. SQL ownership and retention are external.
const a=require('node:assert/strict');
const tables=new Set(['sale_backups','delete_backups','requests','receipts','restore_receipts']);
function guards(table){
 a.ok(tables.has(table));
 const sql=[];
 for(const op of ['UPDATE','DELETE','INSERT']){
  let duplicate='id=NEW.id';
  if(table!=='sale_backups')duplicate+=' OR rowid=NEW.rowid';
  if(table==='requests')duplicate+=' OR '+['databaseId','cutId','clientKey'].map(k=>
   "json_extract(body,'$."+k+"')=json_extract(NEW.body,'$."+k+"')").join(' AND ');
  const predicate=op==='INSERT'?' WHEN EXISTS (SELECT 1 FROM '+table+' WHERE '+duplicate+')':'';
  sql.push('CREATE TRIGGER lock_'+table+'_'+op+' BEFORE '+op+' ON '+table+predicate+
   " BEGIN SELECT RAISE(ABORT,'immutable deletion evidence'); END");
 }
 return sql;
}
function protect(db,table){
 a.ok(db.isTransaction);
 for(const sql of guards(table))db.exec(sql);
}
function checkTable(db,name){
 const triggers=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND tbl_name=? AND (tbl_name='sale_backups' OR name GLOB 'lock_*')").all(name);
 a.deepEqual(triggers.map(row=>row.sql).sort(),guards(name).sort());
}
function checkClient(db){
 a.ok(db.isTransaction);
 for(const name of tables)if(name!=='sale_backups')checkTable(db,name);
}
function install(db,kind){
 a.ok(!db.isTransaction);
 db.exec('BEGIN IMMEDIATE');
 try{
  if(kind==='sale'){
   db.exec('CREATE TABLE sale_backups(id TEXT PRIMARY KEY, raw TEXT NOT NULL) WITHOUT ROWID');
   protect(db,'sale_backups');
  }else{
   a.equal(kind,'client');
   for(const name of tables)if(name!=='sale_backups')protect(db,name);
  }
  db.exec('COMMIT');
 }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
}
function saleStorage(db){
 a.ok(!db.isTransaction&&db.prepare('PRAGMA database_list').get().file);
 db.exec('PRAGMA synchronous=FULL');
 a.ok(['delete','truncate','persist','wal'].includes(db.prepare('PRAGMA journal_mode').get().journal_mode));
 function lookup(id){
  a.ok(!db.isTransaction);
  checkTable(db,'sale_backups');
  return db.prepare('SELECT raw FROM sale_backups WHERE id=?').get(id)?.raw??null;
 }
 function insertOnce(id,raw){
  a.ok(!db.isTransaction);
  db.exec('BEGIN IMMEDIATE');
  try{
   const select=db.prepare('SELECT raw FROM sale_backups WHERE id=?');
   checkTable(db,'sale_backups');
   if(!select.get(id))a.equal(db.prepare('INSERT INTO sale_backups VALUES(?,?)').run(id,raw).changes,1);
   a.ok(select.get(id).raw===raw);
   db.exec('COMMIT');
   return true;
  }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
 }
 return Object.freeze({insertOnce,lookup});
}
module.exports=Object.freeze({install,saleStorage,checkClient});
