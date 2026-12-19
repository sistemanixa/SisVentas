'use strict';
const fs=require('node:fs'),path=require('node:path');
const {digest}=require('../../cotizador/labor-guard');
const a=require('node:assert/strict');
const same=require('node:util').isDeepStrictEqual;
function append(file,data){
 fs.writeFileSync(file,JSON.stringify(data),{flag:'wx',mode:0o600,flush:true});
 a.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),data);
}
function journal(plan){
 const {file,hash,after}=plan;
 const id=path.basename(file,'.json');
 const ticket={id,hash,afterHash:digest(after.sisventas)};
 append(file+'.ticket',ticket);
 return {file,ticket};
}
function load({file,ticket}){
 const b=JSON.parse(fs.readFileSync(file,'utf8'));
 a.deepEqual(JSON.parse(fs.readFileSync(file+'.ticket','utf8')),ticket);
 a.equal(b.id,ticket.id);a.equal(digest(b),ticket.hash);
 return b;
}
function recover(ref,current){
 const b=load(ref);
 const read=suffix=>JSON.parse(fs.readFileSync(ref.file+suffix,'utf8'));
 if(fs.existsSync(ref.file+'.decision')){
  const result=read('.decision');a.deepEqual(result.ticket,ref.ticket);
  a.ok(['stale','committed'].includes(result.status));
  a.equal(result.checksum,digest([result.ticket,result.status]));
  return result.status;
 }
 if(!fs.existsSync(ref.file+'.sent'))return 'prepared';
 a.deepEqual(read('.sent'),ref.ticket);
 // Un árbol coincidente no atribuye una baja al operador sin acuse propio.
 if(digest(current)===ref.ticket.afterHash)return 'unknown';
 if(same(current,b.source.sisventas))return 'unconfirmed';
 return 'changed';
}
async function commit({ref,after,read,transaction,valid}){
 const saved=load(ref),before=saved.source.sisventas;
 a.equal(digest(after),ref.ticket.afterHash);
 a.ok(valid());
 if(fs.existsSync(ref.file+'.decision'))return recover(ref,null);
 if(fs.existsSync(ref.file+'.sent')){
  const current=await read();
  a.ok(valid());
  return recover(ref,current);
 }
 const finish=status=>{append(ref.file+'.decision',{ticket:ref.ticket,status,checksum:digest([ref.ticket,status])});return status;};
 const actual=await read();
 a.ok(valid());load(ref);
 if(!same(actual,before))return finish('stale');
 append(ref.file+'.sent',ref.ticket);
 const result=await transaction(value=>{
  if(!valid()||!same(value,before))return;
  return structuredClone(after);
 });
 a.ok(valid());load(ref);
 if(!result.committed)return finish('stale');
 a.deepEqual(result.snapshot.val(),after);
 return finish('committed');
}
module.exports={journal,load,recover,commit};
