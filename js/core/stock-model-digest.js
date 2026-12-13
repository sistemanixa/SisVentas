'use strict';
(function(root){
const node=typeof module==='object'&&module.exports;
const crypto=node?require('node:crypto'):null;
const invalid=message=>Object.assign(Error(message),{statusCode:400,code:"SV_PAYMENT_INDEX_INPUT"});
function plain(v){return v&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));}
function assign(obj,key,value){Object.defineProperty(obj,key,{value,writable:true,enumerable:true,configurable:true});}
function recordKey(key){if(typeof key!=='string'||!key||new TextEncoder().encode(key).length>768||/[.#$\[\]\/\x00-\x1f\x7f]/.test(key))throw invalid('Clave de pago inválida');return key;}
function canonical(v){if(v==null)return 'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(typeof v==='object')return '{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
function normalizeRtdb(value,depth=0,ancestors=new Set()){
 if(depth>32)throw invalid('Pago demasiado anidado');
 if(value===null)return null;
 if(typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number'){if(!Number.isFinite(value))throw invalid('Número de pago inválido');return Object.is(value,-0)?0:value;}
 if(!plain(value)&&!Array.isArray(value))throw invalid('Valor de pago inválido');
 if(ancestors.has(value))throw invalid('Pago circular');ancestors.add(value);
 try{
  const out={};let count=0,max=-1,numeric=true;
  for(const key of Object.keys(value)){
   recordKey(key);const next=normalizeRtdb(value[key],depth+1,ancestors);if(next===null)continue;
   assign(out,key,next);count++;
   if(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>2147483647)numeric=false;else max=Math.max(max,Number(key));
  }
  if(!count)return null;
  if(numeric&&max<2*count){const array=Array(max+1).fill(null);for(const key of Object.keys(out))array[Number(key)]=out[key];return array;}
  return out;
 }finally{ancestors.delete(value);}
}

const digest=v=>crypto.createHash('sha256').update(canonical(v)).digest('hex'),sourceDigest=v=>digest(normalizeRtdb(v??null));
if(node)module.exports=Object.freeze({canonical,digest,sourceDigest,normalizeRtdb});
else {
 const image=value=>canonical(normalizeRtdb(value??null));
 async function hash(text){
  const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
 }
 async function prepare(records){
  const cache=new Map();
  for(const row of records){const text=image(row);if(!cache.has(text))cache.set(text,await hash(text));}
  return Object.freeze({sourceDigest(row){
   const text=image(row);
   if(!cache.has(text))throw Error('El registro cambió durante la preparación.');
   return cache.get(text);
  }});
 }
 root.SVStockImages=Object.freeze({prepare,sourceDigest:row=>hash(image(row))});
}
})(globalThis);
