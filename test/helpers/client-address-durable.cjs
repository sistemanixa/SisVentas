'use strict';
// Ensayo local exclusivo. El planificador usa el coordinador ficticio y nunca abre Firebase.
const {DatabaseSync}=require('node:sqlite');
const {open}=require('./client-address-exclusive-trial.cjs');
const {isDeepStrictEqual:same}=require('node:util');
const kind='v4-fictional';
function requireState(ok,reason){
 if(!ok)throw Object.assign(Error('No se confirmó el domicilio.'),{code:'SV_CLIENT_ADDRESS_TRIAL',reason});
}
function connect(file,{initial,session,checkpoint=()=>{},readOnly=false}){
 const db=new DatabaseSync(file,{readOnly});
 db.exec('PRAGMA busy_timeout=3000');
 function transaction(body){
  db.exec('BEGIN IMMEDIATE');
  try{
   const result=body();
   db.exec('COMMIT');
   return result;
  }catch(error){db.exec('ROLLBACK');throw error;}
 }
 if(initial)transaction(()=>{
  db.exec('CREATE TABLE snapshot(k INTEGER PRIMARY KEY CHECK(k=1), revision INTEGER NOT NULL, body TEXT NOT NULL);'+
   'CREATE TABLE intents(id TEXT PRIMARY KEY, base INTEGER NOT NULL, review TEXT NOT NULL, ticket TEXT NOT NULL)');
  db.prepare('INSERT INTO snapshot VALUES(1,0,?)').run(JSON.stringify(initial));
 });
 const read=()=>db.prepare('SELECT revision,body FROM snapshot WHERE k=1').get();
 const load=id=>db.prepare('SELECT * FROM intents WHERE id=?').get(id);
 function stage(snapshot,intent){
  const reviews=new Map();
  if(intent)reviews.set(intent.id,JSON.parse(intent.review));
  const store={kind,image:JSON.parse(snapshot.body),reviews};
  return {store,api:open({kind,store,session})};
 }
 function prepare(input,method="prepare"){
  return transaction(()=>{
   const row=read(),{store,api}=stage(row),ticket=api[method](input);
   db.prepare('INSERT INTO intents VALUES(?,?,?,?)').run(ticket.id,row.revision,
    JSON.stringify(store.reviews.get(ticket.id)),JSON.stringify(ticket));
   return ticket;
  });
 }
 function inspect(ticket){
  const intent=load(ticket?.id);
  requireState(intent&&same(JSON.parse(intent.ticket),ticket),'ticket');
  const row=read(),{store,api}=stage(row,intent),result=api.resolve(ticket);
  if(result.status==='prepared'&&intent.base!==row.revision)return {result:{status:'stale'}};
  return {result,row,api,store};
 }
 function recover(clientKey){
  const actor=session();
  const matches=[];
  const row=read();
  for(const intent of db.prepare('SELECT * FROM intents ORDER BY rowid DESC').all()){
   const review=JSON.parse(intent.review);
   if(review.actor.uid!==actor?.uid||review.actor.sessionId!==actor?.sessionId||review.scope.clientKey!==clientKey)continue;
   const ticket=JSON.parse(intent.ticket);
   const result=stage(row,intent).api.resolve(ticket);
   matches.push({ticket,status:result.status==='prepared'&&row.revision!==intent.base?'stale':result.status});
  }
  return matches;
 }
 function resolve(ticket){return inspect(ticket).result;}
 async function confirm(ticket,validate=()=>{}){
  const stable=structuredClone(ticket),before=inspect(stable);
  if(before.result.status==='committed')return before.result;
  requireState(before.result.status==='prepared','stale');
  await before.api.confirm(stable,validate);
  await checkpoint('planned');
  const result=transaction(()=>{
   validate();
   const current=inspect(stable);
   if(current.result.status==='committed')return current.result;
   requireState(current.result.status==='prepared'&&current.row.revision===before.row.revision&&
    current.row.body===before.row.body,'stale');
   const changes=db.prepare('UPDATE snapshot SET body=?,revision=revision+1 WHERE k=1 AND revision=?')
    .run(JSON.stringify(before.store.image),before.row.revision).changes;
   requireState(changes===1,'stale');
   checkpoint('staged');
   const verified=resolve(stable);
   requireState(verified.status==='committed','receipt');
   return verified;
  });
  await checkpoint('committed');
  return result;
 }
 return {prepare:input=>prepare(input),prepareAddress:input=>prepare(input,"prepareAddress"),recover,resolve,confirm,close:()=>db.close(),read:()=>JSON.parse(read().body)};
}
module.exports={connect};
