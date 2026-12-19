'use strict';
// Servicio de ensayo. El recibo y el UID provienen del servicio, nunca del formulario.
const fs=require('node:fs'),path=require('node:path');
const {DatabaseSync,backup}=require('node:sqlite');
const {createHash,randomUUID}=require('node:crypto');
const {digest}=require('./labor-guard');
const {check}=require('./local-admin-delete-plan-v4');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function fingerprint(file){
 check(fs.lstatSync(file).isFile(),'snapshot');
 const fd=fs.openSync(file,'r'),h=createHash('sha256'),buf=Buffer.alloc(65536);
 try{
  let n;
  while((n=fs.readSync(fd,buf,0,buf.length,null)))h.update(buf.subarray(0,n));
  return h.digest('hex');
 }finally{fs.closeSync(fd);}
}
function proof({id,reviewHash,uid},snapshotHash){
 return digest({kind:'v4-fictional-snapshot-1',id,reviewHash,uid,snapshotHash});
}
function validate(file,ref){
 check(proof(ref,fingerprint(file))===ref.backupHash,'snapshot-proof');
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','snapshot-integrity');
  const get=(table,k)=>{
   const row=db.prepare('SELECT body,hash FROM '+table+' WHERE k=?').get(k);
   if(!row)return null;
   const body=JSON.parse(row.body);check(digest(body)===row.hash,'snapshot-row');return body;
  };
  const review=get('reviews',ref.id),databaseId=get('meta','databaseId');
  check(review&&digest(review)===ref.reviewHash&&review.actor.uid===ref.uid&&review.databaseId===databaseId&&
   (get('meta','head')||databaseId)===review.cutId&&!get('cancelled',ref.id)&&
   !get('records','sv_labor_receipts/'+ref.id),'snapshot-cut');
 }finally{db.close();}
}
function location(vault,ref){
 check(path.isAbsolute(vault)&&hex(ref.backupHash),'vault');
 return path.join(vault,ref.backupHash+'.sqlite');
}
async function capture({file,vault,review}){
 check(path.isAbsolute(vault),'vault');
 fs.mkdirSync(vault,{recursive:true,mode:0o700});
 const tmp=path.join(vault,randomUUID()+'.part');
 fs.closeSync(fs.openSync(tmp,'wx',0o600));
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  await backup(db,tmp);
  const fd=fs.openSync(tmp,'r+');
  try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  const snapshotHash=fingerprint(tmp),ref={id:review.id,reviewHash:digest(review),uid:review.actor.uid};
  ref.backupHash=proof(ref,snapshotHash);
  const dest=location(vault,ref);
  try{fs.copyFileSync(tmp,dest,fs.constants.COPYFILE_EXCL);}catch(e){if(e.code!=='EEXIST')throw e;}
  const saved=fs.openSync(dest,'r+');
  try{fs.fsyncSync(saved);}finally{fs.closeSync(saved);}
  validate(dest,ref);
  return snapshotHash;
 }finally{db.close();fs.unlinkSync(tmp);}
}
function restore({mode,vault,destination,receipt,uid}){
 check(mode==='v4-fictional'&&receipt?.status==='committed'&&hex(receipt.reviewHash)&&
  typeof uid==='string'&&uid&&path.isAbsolute(destination),'restore');
 const ref={...receipt,uid},source=location(vault,ref);
 validate(source,ref);
 // No abrir ni reemplazar una base de servicio. Publicar sólo después de verificar la copia.
 fs.mkdirSync(destination,{mode:0o700});
 const temp=path.join(destination,'restore.part'),out=path.join(destination,'recovered.sqlite');
 fs.copyFileSync(source,temp,fs.constants.COPYFILE_EXCL);
 const fd=fs.openSync(temp,'r+');
 try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 validate(temp,ref);
 fs.renameSync(temp,out);
 return out;
}
function verify(vault,ref){validate(location(vault,ref),ref);}
module.exports={capture,proof,restore,verify};
