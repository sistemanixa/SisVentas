'use strict';
// Test-only closed database. No application store, network or permission changes.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const M=require('./return-absence-model.cjs'),{check}=M;
function open(file,init=false){
 const db=new DatabaseSync(file);
 const triggers=[];
 for(const table of ['originals','refs'])for(const change of ['INSERT','UPDATE','DELETE']){
  triggers.push('CREATE TRIGGER watch_'+table+'_'+change+' AFTER '+change+' ON '+table+' BEGIN UPDATE control SET rev=rev+1 WHERE k=1; END');
 }
 function integrity(){
  const installed=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger'").all().map(r=>r.sql);
  check(installed.length===triggers.length&&triggers.every(s=>installed.includes(s)));
 }
 if(init){
  db.exec(`CREATE TABLE originals(domain TEXT,id TEXT,body TEXT NOT NULL,PRIMARY KEY(domain,id));
   CREATE TABLE refs(alias TEXT,domain TEXT,id TEXT,PRIMARY KEY(alias,domain,id));
   CREATE INDEX inverse ON refs(domain,id);
   CREATE TABLE control(k INTEGER PRIMARY KEY CHECK(k=1),policy TEXT,epoch TEXT,rev INTEGER CHECK(rev BETWEEN 0 AND 9007199254740991),sealed INTEGER);
   CREATE TABLE decision(id TEXT PRIMARY KEY,body TEXT NOT NULL);`);
  db.prepare('INSERT INTO control VALUES(1,?,?,0,0)').run(M.policy,randomUUID());
  for(const sql of triggers)db.exec(sql);
 }
 function tx(mode,fn){
  db.exec('BEGIN '+mode);
  try{const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}
 }
 function proof(){
  integrity();
  const c=db.prepare('SELECT * FROM control WHERE k=1').get();
  check(c?.policy===M.policy&&c.epoch&&Number.isSafeInteger(c.rev)&&c.sealed===c.rev);
  return {...c};
 }
 const insert=db.prepare('INSERT INTO refs VALUES(?,?,?)');
 function project(domain,id,row){
  for(const alias of M.entries(domain,id,row))insert.run(alias,domain,id);
 }
 function change(domain,id,before,after){
  const old=db.prepare('SELECT body FROM originals WHERE domain=? AND id=?').get(domain,id);
  check(same(old?JSON.parse(old.body):null,before));
  db.prepare('DELETE FROM refs WHERE domain=? AND id=?').run(domain,id);
  if(after===null)db.prepare('DELETE FROM originals WHERE domain=? AND id=?').run(domain,id);
  else{
   const body=JSON.stringify(after);check(same(after,JSON.parse(body)));
   db.prepare('INSERT OR REPLACE INTO originals VALUES(?,?,?)').run(domain,id,body);
  }
  project(domain,id,after);
 }
 function write(changes){
  return tx('IMMEDIATE',()=>{
   proof();
   for(const x of changes)change(...x);
   db.exec('UPDATE control SET sealed=rev WHERE k=1');
  });
 }
 function rebuild(){
  return tx('IMMEDIATE',()=>{
   integrity();
   db.exec('DELETE FROM refs');
   for(const {domain,id,body}of db.prepare('SELECT * FROM originals').all())project(domain,id,JSON.parse(body));
   db.prepare('UPDATE control SET epoch=?,policy=?,sealed=rev WHERE k=1').run(randomUUID(),M.policy);
  });
 }
 // Only matching documents cross this boundary. An empty set requires the same seal.
 const observations=new WeakMap();
 function inspect(id,sale){
  return tx('DEFERRED',()=>{
   const seal=proof(),target=M.describe(id,sale);
   const rows=db.prepare(`SELECT alias,domain,id,body FROM refs LEFT JOIN originals USING(domain,id)
    WHERE alias IN (SELECT value FROM json_each(?))`).all(JSON.stringify(target.tokens));
   const view=M.classify(target,rows.map(r=>({...r,row:JSON.parse(r.body)})));
   const observation={seal,view,probes:target.tokens.length,rows:rows.length};
   observations.set(observation,structuredClone({id,sale,observation}));
   return observation;
  });
 }
 // A decision witness, not a sale conversion. Final proof and list projection share the lock.
 function decide(id,initial,final,changes=[]){
  return tx('IMMEDIATE',()=>{
   const first=observations.get(initial),last=observations.get(final);
   check(first&&last&&first!==last&&same(first,last)&&same(first.observation,initial)&&same(last.observation,final));
   check(same(final.seal,proof())&&!final.view.blocked.length);
   const lists=final.view.lists;
   check(changes.length===Object.keys(lists).length&&new Set(changes.map(x=>x[1])).size===changes.length);
   for(const [domain,key,old,next] of changes)check(domain==='listas_materiales'&&Object.hasOwn(lists,key)&&same(lists[key],old)&&next?.estado==='cancelada');
   for(const x of changes)change(...x);
   db.exec('UPDATE control SET sealed=rev WHERE k=1');
   db.prepare('INSERT INTO decision VALUES(?,?)').run(id,JSON.stringify(final.seal));
  });
 }
 return {inspect,write,decide,rebuild,close:()=>db.close(),count:()=>db.prepare('SELECT COUNT(*) n FROM decision').get().n};
}
module.exports={open};
