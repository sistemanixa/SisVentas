'use strict';
// Read-side barrier only: no projection, authorization grant, cache or writes.
const PENDING='sv_purchase_pending',HEAD='sv_purchase_head';
const fault=(code,statusCode,message)=>Object.assign(new Error(message),{code,statusCode});
const pending=()=>fault('SV_PURCHASE_PENDING',409,'Hay una compra actualizando sus vínculos. Esperá a que termine y volvé a intentar.');
const changed=()=>fault('SV_PURCHASE_READ_CHANGED',409,'Una compra cambió durante la consulta. Volvé a intentar.');
const review=()=>fault('SV_PURCHASE_PENDING_REVIEW',409,'No se pudo verificar el estado de las compras. Conservá la operación para revisarla.');
const unavailable=()=>fault('SV_PURCHASE_PENDING_UNAVAILABLE',503,'No se pudo consultar el estado de las compras. Volvé a intentar.');
const validKey=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function create({read}={}){
 if(typeof read!=='function')throw TypeError('Se requiere un lector de metadatos.');
 const tickets=new WeakMap();
 async function capture(reader,assertActive=()=>{}){
  async function get(path){assertActive();let value;try{value=await reader(path);}catch{throw unavailable();}assertActive();return value;}
  const first=await get(HEAD),markers=await get(PENDING),last=await get(HEAD);
  if((first!==null&&!validKey(first))||(last!==null&&!validKey(last))||markers!==null&&!plain(markers))throw review();
  if(first!==last)throw changed();
  if(markers!==null){const entries=Object.entries(markers);if(entries.some(([key,value])=>!validKey(key)||value!==true)||entries.length&&last===null)throw review();if(entries.length)throw pending();}
  return last;
 }
 function mint(head,scope=null){const ticket=Object.freeze(Object.create(null));tickets.set(ticket,{head,scope});return ticket;}
 async function complete(ticket,reader,scope,assertActive){
  const state=ticket&&tickets.get(ticket);if(!state||state.scope!==scope)throw fault('SV_PURCHASE_READ_TICKET',409,'La comprobación de la consulta ya no está disponible.');
  tickets.delete(ticket);const head=await capture(reader,assertActive);if(head!==state.head)throw changed();
 }
 async function begin(){return mint(await capture(read));}
 async function finish(ticket){return complete(ticket,read,null);}
 async function withRead(work){
  if(typeof work!=='function')throw TypeError('Se requiere una consulta concreta.');
  const ticket=await begin();try{const value=await work();await finish(ticket);return value;}finally{tickets.delete(ticket);}
 }
 async function protect(scope){
  if(typeof scope?.get!=='function'||typeof scope?.beforeCommit!=='function'||typeof scope?.assertActive!=='function')throw TypeError('Se requiere un guardado coordinado vigente.');
  const head=await capture(path=>scope.get(path),()=>scope.assertActive()),ticket=mint(head,scope);
  try{scope.beforeCommit(async context=>{
   if(typeof context?.readFresh!=='function'||typeof context?.assertActive!=='function'){tickets.delete(ticket);throw review();}
   // Guard is already in its committing phase: use its final live assertion,
   // never scope.assertActive(), which accepts only the working phase.
   await complete(ticket,context.readFresh,scope,context.assertActive);
  });}catch(error){tickets.delete(ticket);throw error;}
 }
 return Object.freeze({begin,finish,withRead,protect});
}
module.exports={HEAD,PENDING,create};
