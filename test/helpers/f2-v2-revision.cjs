'use strict';
// Only for a new synthetic SQLite cut. No migration or inferred historical revisions.
const {DatabaseSync}=require('node:sqlite');
const {sign,verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest}=require('../../cotizador/labor-guard');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./oc-integral-sqlite.cjs');
const {databaseURL}=require('./oc-point-command.cjs');
const Port=require('./oc-point-backup.cjs');
const V2=require('./oc-search-blocks-v2.cjs');
function check(ok,reason){if(!ok)throw Error(reason);}
const schema={
 f2_unique_ack:"CREATE TRIGGER f2_unique_ack BEFORE INSERT ON oc_ack WHEN EXISTS(SELECT 1 FROM oc_ack WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT,'immutable'); END",
 f2_unique_log:"CREATE TRIGGER f2_unique_log BEFORE INSERT ON f2_log WHEN NEW.rev IS NOT COALESCE((SELECT MAX(rev) FROM f2_log),0)+1 OR EXISTS(SELECT 1 FROM f2_log WHERE id=NEW.id OR frame=NEW.frame) OR NOT EXISTS(SELECT 1 FROM oc_ack WHERE id=NEW.id AND hash=NEW.proof) BEGIN SELECT RAISE(ABORT,'immutable'); END",
 f2_log:'CREATE TABLE f2_log(rev INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,proof TEXT NOT NULL,frame TEXT UNIQUE)',
 f2_append:`CREATE TRIGGER f2_append AFTER INSERT ON oc_ack BEGIN
  INSERT INTO f2_log(rev,id,proof,frame)
   VALUES(COALESCE((SELECT MAX(rev) FROM f2_log),0)+1,NEW.id,NEW.hash,json_extract(NEW.body,'$.frameHash'));
  SELECT CASE WHEN json_type(NEW.body,'$.frameHash') IS NOT NULL AND
   (json_type(NEW.body,'$.decision.revision') IS NOT 'integer' OR
   json_extract(NEW.body,'$.decision.revision') IS NOT (SELECT MAX(rev) FROM f2_log))
   THEN RAISE(ABORT,'revision conflict') END;
 END`
};
for(const table of ['oc_ack','f2_log']){
 for(const action of ['UPDATE','DELETE']){
  const name='f2_'+table+'_'+action;
  schema[name]='CREATE TRIGGER '+name+' BEFORE '+action+' ON '+table+" BEGIN SELECT RAISE(ABORT,'immutable'); END";
 }
}
function install(file){
 const db=new DatabaseSync(file);
 try{
  db.exec('BEGIN IMMEDIATE');
  check(db.prepare('SELECT name FROM oc_scope WHERE id=1').get()?.name===base,'scope');
  check(!db.prepare('SELECT 1 FROM oc_ack LIMIT 1').get(),'existing history');
  db.exec(schema.f2_log);
  for(const [name,sql] of Object.entries(schema))if(name!=='f2_log')db.exec(sql);
  db.exec('COMMIT');
 }finally{db.close();}
}
function state(file,id){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  db.exec('BEGIN');
  const get=db.prepare('SELECT sql FROM sqlite_schema WHERE name=?');
  for(const [name,text]of Object.entries(schema))check(get.get(name)?.sql===text,'metadata');
  const revision=db.prepare('SELECT COALESCE(MAX(rev),0) n FROM f2_log').get().n;
  check(Number.isSafeInteger(revision)&&revision>=0,'revision');
  const row=id&&db.prepare('SELECT rev,proof,frame FROM f2_log WHERE id=?').get(id);
  return {revision,row};
 }finally{db.close();}
}
function message(proof,decision){
 const {operationId,frameHash,hash}=proof;
 return Buffer.from(JSON.stringify(['oc-decision-v2',databaseURL,base,operationId,frameHash,hash,digest(decision)]));
}
async function plan(x,purpose,input){
 const {file,sessionId}=x,claims=structuredClone(x.current()),intent=structuredClone(input);
 const {operationId:id,orderKey}=intent;
 const revision=state(file).revision+1;
 check(Number.isSafeInteger(revision),'revision');
 const {privateKey,publicKey}=x.keys[purpose];
 const open=x.storeFactory||Store.open;
 let decision;
 const storeFactory=(...args)=>{
  const store=open(...args);
  return {...store,atomic:fn=>store.atomic(tx=>{
   // BEGIN IMMEDIATE is already held. Check the installed ledger before any writes.
   check(state(file).revision===revision-1,'revision conflict');
   return fn({...tx,insert(proof){
    check(proof.operationId===id&&proof.frameHash&&proof.hash,'proof');
    const msg=message(proof,decision);
    const signature=sign(null,msg,privateKey);
    check(verify(null,msg,publicKey,signature),'key');
    tx.insert({...proof,decision,signature:signature.toString('base64')});
   }});
  })};
 };
 const host={file,keys:x.keys,f4Archive:true,storeFactory,current:()=>x.current(),get sessionId(){return x.sessionId;}};
 const prepared=await V2.prepare(host,purpose,intent);
 check(same(claims,x.current())&&sessionId===x.sessionId,'session');
 decision={revision,purpose,orderKey,sessionId,claims,binding:digest(intent),ticket:digest(prepared.ticket)};
 return {ticket:prepared.ticket,commit(ticket){
  const result=prepared.commit(ticket);
  return {...result,decisionRevision:revision};
 }};
}
function recover({file,publicKeys,current,session,purpose,orderKey,id,binding}){
 const active=session();
 check(typeof active==='string'&&active,'session');
 let proof;
 const storeFactory=(...args)=>{
  const s=Store.open(...args);
  return {close:s.close,snapshot(){
   const v=s.snapshot();
   return {...v,one(k){
    proof=v.one(k);
    const cfg=v.read('sv_purchase_protocol/config');
    check(cfg?.schema===2&&cfg.approvalSchema===2&&cfg.ready&&cfg.paymentHistorySession===active,'session');
    return proof;
   }};
  }};
 };
 const port=Port.open({file,publicKeys,current,databaseURL,storeFactory});
 try{
  const sealed=port.readBackup(id);
  check(sealed&&proof?.decision,'unbound');
  const {ticket}=V2.unpack(sealed,publicKeys[purpose]);
  const {signature,decision,...raw}=proof;
  const {row,revision}=state(file,id);
  check(row&&row.proof===digest(proof)&&row.rev===decision.revision&&row.rev<=revision&&row.frame===raw.frameHash,'revision');
  const expected={revision:row.rev,purpose,orderKey,sessionId:active,claims:current(),binding,ticket:digest(ticket)};
  check(same(decision,expected)&&ticket.body.id===id&&ticket.body.sessionId===active&&
   ticket.body.purpose===purpose&&ticket.body.orderKey===orderKey&&same(ticket.body.claims,expected.claims),'binding');
  check(verify(null,message(raw,decision),publicKeys[purpose],Buffer.from(signature,'base64')),'signature');
  check(session()===active&&same(current(),decision.claims),'session');
  return {operationId:id,status:'replay',committed:true,decisionRevision:row.rev};
 }finally{port.close();}
}
module.exports={install,state,plan,recover};
