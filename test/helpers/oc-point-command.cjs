'use strict';
// Private command adapter for the point receiver. Never opens a network connection.
const {DatabaseSync}=require('node:sqlite');
const {isDeepStrictEqual:same}=require('node:util');
const {sign,verify}=require('node:crypto');
const {digest}=require('../../cotizador/labor-guard');
const {wire}=require('./v4-oc-lease-local.cjs');
const {createOCSession}=require('./v4-oc-signed-tree.cjs');
const Port=require('./oc-point-backup.cjs');
const Store=require('../../cotizador/purchase-receipt-sqlite-v4');
const {set}=require('./purchase-order-receipt-persistence.fixture.cjs');
const DB=require('./oc-integral-sqlite.cjs');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const databaseURL='http://127.0.0.1:9909/?ns=demo-point-f2',cutId='fixture-cut';
// Optional synchronous host session generation, independent of the payment cut.
// Legacy callers only revalidate claims and persisted authority. Never persist
// this value. A changed or unreadable generation retires this handle for good.
function open({file,current:claimsNow,keys,beforeApply,storeFactory=Store.open,coordinatedSession,currentSession}){
 let active=true,generation;
 function session(){
  try{
   const value=currentSession();
   if(typeof value==='string'&&value.trim()&&value===value.trim())return value;
  }catch{}
  active=false;throw Error('session');
 }
 if(currentSession!==undefined)generation=session();
 function current(){
  check(active,'session');
  const value=claimsNow();
  if(generation!==undefined&&session()!==generation){
   active=false;throw Error('session');
  }
  return value;
 }
 const claims=structuredClone(current()),identity={uid:claims.uid,claims};
 const issuer=createOCSession({databaseURL,cutId,identity,claimsNow:current,keyPairs:keys});
 const sql=new DatabaseSync(file);
 // Staging is not a decision. Only a matching frame can consume it inside
 // the original BEGIN IMMEDIATE. A crash before the ack leaves no terminal.
 sql.exec(`PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS point_stage(frame TEXT PRIMARY KEY,id TEXT,rev INTEGER,binding TEXT,signature TEXT);
 CREATE TABLE IF NOT EXISTS point_terminal(id TEXT PRIMARY KEY,frame TEXT UNIQUE,rev INTEGER UNIQUE,binding TEXT,signature TEXT);
 CREATE TRIGGER IF NOT EXISTS point_decide AFTER INSERT ON oc_ack
 WHEN EXISTS(SELECT 1 FROM point_stage WHERE frame=json_extract(NEW.body,'$.frameHash'))
 BEGIN
  INSERT INTO point_terminal SELECT id,frame,rev,binding,signature FROM point_stage
    WHERE frame=json_extract(NEW.body,'$.frameHash') AND id=NEW.id AND rev=(SELECT COUNT(*) FROM oc_ack);
  SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'stale decision') END;
  DELETE FROM point_stage WHERE frame=json_extract(NEW.body,'$.frameHash');
 END;`);
 let db,port;
 try{
  db=storeFactory(file,DB.base);
  port=Port.open({file,current,databaseURL,publicKeys:issuer.publicKeys,storeFactory});
 }catch(error){db?.close();sql.close();throw error;}
 const live=()=>check(same(current(),claims),'session');
 const message=(purpose,id,binding,frame,rev)=>Buffer.from(JSON.stringify(['point-command-v1',databaseURL,cutId,claims.uid,purpose,id,binding,frame,rev]));
 function recover(purpose,input){
  live();
  const {operationId:id,orderKey}=input;
  check(['receipt','annul'].includes(purpose)&&typeof id==='string'&&/^[-_a-zA-Z0-9]{7,120}$/.test(id),'command');
  const row=sql.prepare('SELECT * FROM point_terminal WHERE id=?').get(id);
  if(!row){const v=db.snapshot();try{check(!v.one(id),'unbound');live();return null;}finally{v.close();}}
  const binding=digest(input);
  check(row.binding===binding&&verify(null,message(purpose,id,binding,row.frame,row.rev),
   issuer.publicKeys[purpose],Buffer.from(row.signature,'base64')),'binding');
  const {backup,receipt}=port.readBackup(id);
  check(backup.frame.frameHash===row.frame&&backup.frame.purpose===purpose&&backup.frame.orderKey===orderKey&&
   receipt.result.committed===true&&receipt.result.operationId===id,'proof');
  live();
  return {operationId:id,committed:true,status:'replay',decisionRevision:row.rev};
 }
 async function send(purpose,input){
  const intent=structuredClone(input),prior=recover(purpose,intent);
  if(prior)return prior;
  const {orderKey,operationId:id}=intent,binding=digest(intent);
  const count=()=>sql.prepare('SELECT COUNT(*) n FROM oc_ack').get().n;
  const revision=count(),view=db.snapshot(),points=new Map();
  let frameForReadback;
  const readPoint=p=>{
   live();
   check(p.includes('/')||/^sv_[a-z_]+_config$/.test(p)||['sv_purchase_pending','sv_purchase_commercial_active','sv_labor_guard'].includes(p),'unbounded '+p);
   check(!/^sisventas\/[^/]+$|^sv_[^/]+\/v1$/.test(p),'collection');
   if(!points.has(p)){
    if(p==='sv_purchase_pending')check(view.hasPending()===false,'pending');
    const value=p==='sv_purchase_pending'?null:view.read(p);
    check(value!==undefined,'missing read');
    points.set(p,wire(value));
   }
   return structuredClone(points.get(p));
  };
  // Compression is optional. A failed equality proof can never create an OLD.
  // Keep every independently read term when the range is not an exact match.
  readPoint.exactSearch=(path,expected)=>{
   live();
   try{return view.exactSearch(path,expected)>0;}
   catch(error){
    if(error.message!=='Almacén de compras inconsistente')throw error;
    return false;
   }
  };
  try{
   const initial={};
   for(const p of ['sisventas/config/stockFlow','sv_labor_guard','sv_purchase_protocol/config']){
    const value=readPoint(p);if(value!==null)set(initial,p,value);
   }
   // Compare an independent readback of the signed destinations with the
   // issuer's expected patch. Never reload other sales, orders or backups.
   const read=async()=>{
    live();const v=db.snapshot(),data=structuredClone(initial);
    try{
     const f=frameForReadback;
     check(f&&v.one(id)?.frameHash===f.frameHash,'unconfirmed');
     for(const [p,x] of Object.entries(f.preconditions))if(x!==null)set(data,p,x);
     for(const p of Object.keys(f.patch)){
      const value=v.read(p);check(value!==undefined,'missing read');set(data,p,wire(value));
     }
     live();return {revision:count(),data:wire(data)};
    }finally{v.close();}
   };
   const configured=initial.sv_purchase_protocol?.config?.paymentHistorySession;
   if(configured||coordinatedSession)check(configured===coordinatedSession&&!!coordinatedSession,'cut');
   const lab={databaseURL,coordinatedSession,read,async commit(q){
    live();
    const {frame}=q.init.demoFrame;
    check(frame.operationId===id&&frame.purpose===purpose&&frame.orderKey===orderKey,'intent');
    frameForReadback=frame;
    const rev=revision+1,hash=frame.frameHash;
    const signature=sign(null,message(purpose,id,binding,hash,rev),keys[purpose].privateKey).toString('base64');
    sql.prepare('INSERT INTO point_stage VALUES(?,?,?,?,?)').run(hash,id,rev,binding,signature);
    try{
     await beforeApply?.();live();
     port.commitWithBackup(q);
    }finally{sql.prepare('DELETE FROM point_stage WHERE frame=?').run(hash);}
    return read();
   }};
   try{
    const reply=await issuer.runRead({initial,readPoint,phase:purpose,orderKey,intent},lab,revision);
    check(reply.packet&&reply.reply.status===200,'unconfirmed');
   }catch(e){
    const ack=recover(purpose,intent);
    if(ack)return ack;
    throw e;
   }
   const ack=recover(purpose,intent);check(ack,'unconfirmed');
   return {...ack,status:'committed'};
  }finally{view.close();}
 }
 return {send,recover,close(){port.close();db.close();sql.close();}};
}
module.exports={open,databaseURL};
