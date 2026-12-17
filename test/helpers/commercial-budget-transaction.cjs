'use strict';
const {isDeepStrictEqual}=require('node:util');
const {apply}=require('./labor-ui-flow.cjs');

function reject(statusCode,message){
 throw Object.assign(Error(message),{statusCode});
}
function validate(value,depth=0){
 if(depth>30)reject(400,'Budget fixture depth');
 if(value===null||typeof value==='string'||typeof value==='boolean'||Number.isFinite(value))return;
 if(!value||typeof value!=='object')reject(400,'Invalid budget JSON');
 for(const [name,child] of Object.entries(value)){
  if(!name||/[.#$/\[\]\u0000-\u001f\u007f]/.test(name)||['__proto__','prototype','constructor'].includes(name))
   reject(400,'Invalid budget field');
  validate(child,depth+1);
 }
}
function create({backend,enabled=false,writes}){
 if(typeof enabled!=='boolean'||!Array.isArray(writes)||!backend?.state||typeof backend.get!=='function')
  throw Error('Invalid budget transaction fixture');
 function commit(input){
  if(!enabled||input?.authorization!=='Bearer fixture-token')reject(403,'Budget fixture disabled or unauthenticated');
  const {path,actual,next}=input;
  const match=typeof path==='string'&&/^sisventas\/presupuestos\/([A-Za-z0-9_-]{1,128})$/.exec(path);
  if(!match||['__proto__','prototype','constructor'].includes(match[1])||
     Object.keys(input).sort().join(',')!=='actual,authorization,next,path')reject(400,'Unexpected budget transaction');
  for(const value of [actual,next]){
   if(!value||typeof value!=='object'||Array.isArray(value)||!Object.keys(value).length)reject(400,'Expected existing budget');
   validate(value);
   if(Buffer.byteLength(JSON.stringify(value))>262144)reject(413,'Budget fixture size');
  }
  const role=backend.get('sv_chat_roles/u');
  if(role?.activo!==true||role.rol!=='admin')reject(403,'Fixture actor changed');
  // Single synchronous turn in the fixture process. Never create or resurrect a missing key.
  const current=backend.get(path);
  if(!isDeepStrictEqual(current,actual))return {committed:false,value:current};
  if(current.id!==next.id||current.fbKey!==next.fbKey||next.fbKey!=null&&next.fbKey!==match[1])
   reject(400,'Budget identity changed');
  const saved=structuredClone(next);
  apply(backend.state,{[path]:saved});
  writes.push({path,value:structuredClone(saved)});
  return {committed:true,value:structuredClone(saved)};
 }
 return {commit};
}

// Self-contained for embedding in the opt-in commercial fixture bootstrap.
// Both abort paths use the authoritative RAM version, never an SDK cache.
// A false SDK result would make guarded-writes retry via an external REST URL.
async function runTransaction({ref,transform,get,post,snapshot,onCommit}){
 const path=ref?.path;
 if(typeof path!=='string'||!/^sisventas\/presupuestos\/[A-Za-z0-9_-]{1,128}$/.test(path))
  throw Error('Unexpected budget SDK transaction');
 const conflict=()=>Object.assign(Error('Otro usuario modificó este presupuesto. Volvé a abrirlo antes de guardar.'),{code:'SV_CONFLICT'});
 const actual=(await get(ref)).val();
 if(!actual)throw conflict();
 const next=transform(structuredClone(actual));
 if(next===undefined)throw conflict();
 if(!next||typeof next!=='object'||Array.isArray(next)||typeof next.then==='function')throw Error('Invalid budget transform');
 const reply=await post({path,actual,next});
 if(reply?.committed===false)throw conflict();
 if(reply?.committed!==true||!reply.value||typeof reply.value!=='object'||Array.isArray(reply.value))
  throw Error('Budget update not confirmed');
 onCommit(ref,structuredClone(reply.value));
 return {committed:true,snapshot:snapshot(reply.value)};
}
module.exports={create,runTransaction};
