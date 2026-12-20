'use strict';
// Offline evidence only. No destination path or writable source handle is accepted.
const {DatabaseSync}=require('node:sqlite');
const {verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,parts}=require('../../cotizador/labor-guard');
const check=(v,reason)=>{if(!v)throw Error(reason);};
function previous(frame,path){
 const keys=parts(path),old=frame.preconditions;
 for(let i=keys.length;i>0;i--){
  const parent=keys.slice(0,i).join('/');
  if(!Object.hasOwn(old,parent))continue;
  let value=old[parent];
  check(value!==undefined,'missing value');
  for(const key of keys.slice(i)){
   if(value===null||typeof value!=='object'||!Object.hasOwn(value,key))return null;
   value=value[key];
  }
  check(value!==undefined,'missing value');
  return structuredClone(value);
 }
 throw Error('missing preimage');
}
function restore({readBackup,id,purpose,orderKey,databaseURL,publicKey}){
 const {backup,receipt}=readBackup(id)||{};
 check(backup?.databaseURL===databaseURL&&backup.guardBefore===null,'archive');
 const {frame,signature}=backup,{frameHash,...body}=frame;
 check(['receipt','annul'].includes(purpose)&&frame.purpose===purpose&&body.operationId===id&&
  body.orderKey===orderKey&&body.cutId==='fixture-cut'&&digest(body)===frameHash&&verify(null,
  Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frameHash])),publicKey,Buffer.from(signature,'base64')),'binding');
 const ack='sv_labor_receipts/'+body.lease.opId;
 check(same(receipt,body.patch[ack])&&receipt.result.operationId===id&&receipt.result.committed===true&&
  body.preconditions[ack]===null&&same(body.preconditions.sv_labor_guard,body.lease)&&body.patch.sv_labor_guard===null,'receipt');
 const paths=Object.keys(body.patch);
 check(paths.includes('sisventas/ordenes/'+orderKey),'order');
 const rows=paths.map(p=>[p,p==='sv_labor_guard'?null:previous(frame,p)]);
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('BEGIN;CREATE TABLE previous(path TEXT PRIMARY KEY, present INTEGER NOT NULL, body TEXT NOT NULL)');
  const insert=db.prepare('INSERT INTO previous VALUES (?,?,?)');
  for(const [path,v]of rows)insert.run(path,Number(v!==null),JSON.stringify(v));
  db.exec('COMMIT');
  const query=db.prepare('SELECT present,body FROM previous WHERE path=?');
  return {paths,read(path){
   const row=query.get(path);check(row,'outside operation');
   const value=JSON.parse(row.body);check(row.present===Number(value!==null),'presence');
   return value;
  },close:()=>db.close()};
 }catch(e){db.close();throw e;}
}
module.exports={previous,restore};
