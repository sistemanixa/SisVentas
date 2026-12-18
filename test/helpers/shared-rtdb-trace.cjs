'use strict';
// Exclusivo de pruebas. Sólo se publican cuentas y bytes de cuerpos HTTP.
const assert=require('node:assert/strict');
const {sourceDigest:hash}=require('../../cotizador/sale-financial-dependencies-model');
function trace(url,send=globalThis.fetch){
 const db=new URL(url);
 assert.equal(db.origin,'http://127.0.0.1:'+db.port);
 assert.match(db.port,/^[1-9]\d{3,4}$/);
 assert.ok(![4173,8080,8766,9046,24189,24204,24205,50861,53490,54658,60226,64314].includes(+db.port));
 assert.match(db.search,/^\?ns=demo-[a-z0-9-]+$/);
 assert.match(db.pathname,/^\/[\w/-]+\.json$/);
 assert.ok(!db.username&&!db.password&&!db.hash);
 const readings=new Map(),accepted=new Map(),journal=new Map();
 let totalSent=0,totalReceived=0,reads=0,conflicts=0,inflight=0,failed=false,empty=null,last=null;
 async function request(target,options={}){
  inflight++;
  try{
   assert.equal(new URL(target).href,db.href);
   const method=options.method||'GET',headers=new Headers(options.headers);
   assert.ok(!headers.has('authorization')&&!headers.has('cookie'));
   assert.ok(method==='GET'||method==='PUT');
   const tag=headers.get('if-match');
   let sent=null;
   if(method==='PUT'){
    assert.ok(tag&&readings.has(tag),'Falta lectura previa con ETag');
    assert.equal(typeof options.body,'string');
    const parsed=JSON.parse(options.body);
    assert.ok(parsed&&typeof parsed==='object'&&!Array.isArray(parsed));
    totalSent+=Buffer.byteLength(options.body);
    sent=hash(parsed);
   }else assert.equal(options.body,undefined);
   const res=await send(db.href,{...options,method,headers,redirect:'error'});
   const bytes=Buffer.from(await res.clone().arrayBuffer());
   totalReceived+=bytes.length;
   if(method==='GET'){
    assert.equal(res.status,200);
    const etag=res.headers.get('etag');
    assert.ok(etag);
    const data=JSON.parse(bytes.toString());
    const value=hash(data);
    if(data?.seal){
     const entries=Object.entries(data.archive||{});
     assert.ok(Number.isSafeInteger(data.revision)&&data.revision===entries.length+1,'El archivo no coincide con la revisión');
     journal.set(etag,{revision:data.revision,entries:new Map(entries.map(([id,e])=>[id,hash(e)]))});
    }
    if(reads===0){assert.equal(data,null);empty=etag}
    else if(data===null)assert.ok(!accepted.size,'Se vació el árbol');
    if(readings.has(etag))assert.equal(readings.get(etag),value);
    readings.set(etag,value);last=etag;reads++;
   }else if(res.status===412)conflicts++;
   else{
    assert.equal(res.status,200);
    assert.ok(!accepted.has(tag),'Dos escrituras aceptadas para la misma versión');
    accepted.set(tag,sent);
   }
   return res;
  }catch(e){failed=true;throw e}
  finally{inflight--}
 }
 function report(){
  assert.ok(!failed&&!inflight&&accepted.size>=2&&last!==empty);
  // Recorrer las imágenes leídas en orden causal, incluso con respuestas concurrentes.
  const next=new Map([...readings].map(([tag,value])=>[value,tag]));
  assert.equal(next.size,readings.size);
  let cursor=empty;
  const seen=new Set();
  while(accepted.has(cursor)){
   assert.ok(!seen.has(cursor));seen.add(cursor);
   const prior=journal.get(cursor);
   cursor=next.get(accepted.get(cursor));
   if(journal.size){
    const current=journal.get(cursor);
    assert.equal(current?.revision,seen.size,'Salto de revisión');
    if(prior)for(const [id,signature] of prior.entries)assert.ok(current.entries.get(id)===signature,'Cambió un comprobante o respaldo anterior');
   }
   assert.ok(cursor,'Falta releer una imagen confirmada');
  }
  assert.equal(seen.size,accepted.size);
  assert.equal(readings.size,seen.size+1);
  assert.equal(cursor,last);
  return {seeds:1,commits:seen.size-1,reads,conflicts,requestBodyBytes:totalSent,responseBodyBytes:totalReceived};
 }
 return {request,report};
}
module.exports={trace};
