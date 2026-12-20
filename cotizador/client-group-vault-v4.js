'use strict';

// Puerto privado del servicio. Ni el SDK del navegador ni los tickets reciben la preimagen.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const sha=value=>createHash('sha256').update(value).digest('hex');
const operation=/^client_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const map=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length>0;
function failure(){
 return Object.assign(Error('No se pudo verificar el respaldo del cliente.'),{status:503,code:'SV_CLIENT_BACKUP_UNAVAILABLE'});
}
function createClientGroupVault({bucket,databaseId,cutId}={}){
 if(typeof bucket?.getMetadata!=='function'||typeof bucket.file!=='function'||
    ![databaseId,cutId].every(x=>typeof x==='string'&&x.trim()===x&&x))throw failure();
 const namespace='client-group-v4/'+sha(databaseId)+'/';
 function valid(id,r){
  return r?.schema===1&&r.id===id&&r.databaseId===databaseId&&r.cutId===cutId&&
   typeof r.actorUid==='string'&&!!r.actorUid&&r.revision!=null&&
   [r.reviewHash,r.sourceHash].every(v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v))&&
   map(r.target)&&map(r.before)&&map(r.patch);
 }
 async function slot(id){
  if(typeof id!=='string'||!operation.test(id))throw failure();
  const [meta]=await bucket.getMetadata();
  const iam=meta?.iamConfiguration,policy=meta?.retentionPolicy;
  if(iam?.uniformBucketLevelAccess?.enabled!==true||iam.publicAccessPrevention!=='enforced'||
     policy?.isLocked!==true||!(Number(policy.retentionPeriod)>0))throw failure();
  return bucket.file(namespace+id+'.json');
 }
 async function read(file,id){
  let bytes;
  try{[bytes]=await file.download({validation:'crc32c'});}
  catch(error){if(error?.code===404)return null;throw failure();}
  const {body,checksum}=JSON.parse(bytes.toString('utf8'));
  if(typeof body!=='string'||sha(body)!==checksum)throw failure();
  const result=JSON.parse(body);
  if(!valid(id,result))throw failure();
  return result;
 }
 async function lookup(id){
  try{return await read(await slot(id),id);}catch{throw failure();}
 }
 async function insertOnce(id,record){
  try{
   if(!valid(id,record))throw failure();
   const body=JSON.stringify(record),expected=JSON.parse(body);
   if(!same(expected,record))throw failure();
   const file=await slot(id);
   try{
    await file.save(Buffer.from(JSON.stringify({body,checksum:sha(body)})),{
     resumable:false,validation:'crc32c',preconditionOpts:{ifGenerationMatch:0},
     contentType:'application/json',metadata:{cacheControl:'private, no-store'}
    });
   }catch(error){if(error?.code!==412)throw failure();}
   const copy=await read(file,id);
   if(!same(copy,expected))throw failure();
   return copy;
  }catch{throw failure();}
 }
 return Object.freeze({insertOnce,lookup});
}
module.exports={createClientGroupVault};
