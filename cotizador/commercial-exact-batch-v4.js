'use strict';
const {isDeepStrictEqual:same}=require('node:util');
const maxBytes=256*1024;
function check(ok){
 if(!ok)throw Object.assign(Error('Lote de verificación incompleto o demasiado grande.'),{statusCode:409,code:'SV_COMMERCIAL_BATCH'});
}
// No cache. One provider invocation per bounded wave, even at the final barrier.
// Provider must enforce maxBytes before sending and return every absence explicitly.
function grouped(load){
 let queue=[];
 async function flush(){
  const batch=queue;
  queue=[];
  try{
   const keys=batch.map(row=>row.key);
   check(Buffer.byteLength(JSON.stringify(keys))<=32768);
   const rows=await load(structuredClone(keys),maxBytes);
   check(Array.isArray(rows)&&rows.length===keys.length&&Buffer.byteLength(JSON.stringify(rows))<=maxBytes);
   for(let i=0;i<keys.length;i++){
    const row=rows[i];
    check(row&&same(row.key,keys[i])&&Object.hasOwn(row,'value')&&row.value!==undefined);
   }
   const values=structuredClone(rows.map(row=>row.value));
   batch.forEach((row,i)=>row.resolve(values[i]));
  }catch(error){for(const row of batch)row.reject(error);}
 }
 return key=>new Promise((resolve,reject)=>{
  queue.push({key,resolve,reject});
  if(queue.length===1)queueMicrotask(()=>{if(queue.length)void flush();});
  if(queue.length===16)void flush();
 });
}
module.exports={grouped};
