'use strict';
// Private, unmounted port. Only a trusted host may supply the store and cut.
// A successful write confirms custody of one snapshot, never the business commit.
const {isDeepStrictEqual:same}=require('node:util');
const {digest,canonical}=require('./labor-guard');
const domains=new Set(['ventas','pagos','ordenes_trabajo','agenda','reclamos','inventario_operativo','comprobantesVenta']);
const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const key=x=>typeof x==='string'&&x.length>0&&Buffer.byteLength(x)<=768&&!/[.#$\[\]/\x00-\x1f\x7f]/.test(x)&&
 !['__proto__','prototype','constructor'].includes(x);
function blocked(){
 return Object.assign(Error('No se pudo comprobar el respaldo de la venta.'),{statusCode:409,code:'SV_SALE_DELETE_BACKUP'});
}
function check(ok){if(!ok)throw blocked();}
function validate(id,r){
 check(plain(r)&&r.schema===1&&r.id===id&&key(r.actorUid)&&key(r.saleKey)&&typeof r.request==='string'&&
  /^[a-f0-9]{64}$/.test(r.request)&&plain(r.originals)&&Object.keys(r).length===6);
 const target='sisventas/ventas/'+r.saleKey;
 check(Object.hasOwn(r.originals,target));
 for(const [path,row] of Object.entries(r.originals)){
  const [root,domain,k,...extra]=path.split('/');
  check(root==='sisventas'&&domains.has(domain)&&key(k)&&!extra.length&&plain(row)&&
   (domain!=='ventas'||path===target)&&(!Object.hasOwn(row,'fbKey')||row.fbKey===k));
 }
}
function create({databaseId,cutId,storage}={}){
 check(key(databaseId)&&key(cutId)&&storage);
 const {insertOnce,lookup}=storage;
 check(typeof insertOnce==='function'&&typeof lookup==='function');
 function address(id){
  check(typeof id==='string'&&/^[a-zA-Z0-9_-]{8,160}$/.test(id)&&key(id));
  return digest({type:'sale-delete-v4',databaseId,cutId,id});
 }
 async function read(id){
  try{
   const slot=address(id);
   const raw=await lookup(slot);
   if(raw===null)return null;
   check(typeof raw==='string');
   const envelope=JSON.parse(raw);
   check(plain(envelope)&&envelope.slot===slot&&Object.keys(envelope).length===3&&
    envelope.hash===digest({slot,record:envelope.record})&&canonical(envelope)===raw);
   validate(id,envelope.record);
   return envelope.record;
  }catch{throw blocked();}
 }
 async function putIfAbsent(id,record){
  try{
   const slot=address(id);
   const frozen=JSON.parse(JSON.stringify(record));
   check(same(record,frozen));
   validate(id,frozen);
   const raw=canonical({slot,record:frozen,hash:digest({slot,record:frozen})});
   // A create-only store must compare an existing value in its own atomic
   // operation. The command independently reads it back before publication.
   check(await insertOnce(slot,raw)===true);
  }catch{throw blocked();}
 }
 return Object.freeze({putIfAbsent,read});
}
module.exports=Object.freeze({create});
