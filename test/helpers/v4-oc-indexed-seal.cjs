'use strict';
// Evidence only. Never an RTDB permission or a replacement for commit-time exclusion.
const {digest}=require('../../cotizador/labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const {createHmac,randomBytes}=require('node:crypto');
const requireEvidence=ok=>{if(!ok)throw Error('Evidencia incompleta');};
function leaves(frame){
 const rows=[],paths=Object.keys(frame.patch).sort(),old=frame.preconditions;
 function walk(path,a,b){
  const keys=v=>v&&typeof v==='object'?Object.keys(v):[];
  const children=new Set([...keys(a),...keys(b)]);
  if(!children.size||typeof a!==typeof b||a===null||b===null)rows.push({path,old:digest([a]),next:digest([b])});
  for(const key of children){
   requireEvidence(!/[.#$[\]\/]/.test(key));
   walk(path+'/'+key,a&&Object.hasOwn(a,key)?a[key]:null,b&&Object.hasOwn(b,key)?b[key]:null);
  }
 }
 for(const path of paths){
  requireEvidence(!paths.some(p=>path.startsWith(p+'/')));
  const parents=Object.keys(old).filter(k=>path===k||path.startsWith(k+'/')).sort((a,b)=>b.length-a.length);
  requireEvidence(parents.length);
  const parent=parents[0];
  let value=old[parent];
  for(const k of path.slice(parent.length).split('/').filter(Boolean))value=value&&Object.hasOwn(value,k)?value[k]:null;
  walk(path,value,frame.patch[path]);
 }
 return rows;
}
function demo(databaseURL){
 requireEvidence(databaseURL==='http://127.0.0.1:9909/?ns=demo-oc-contract');
 const key=randomBytes(32),mac=value=>createHmac('sha256',key).update(JSON.stringify(value)).digest('hex');
 function inspect(input,actor,read){
  const {frameHash,...f}=input,L=f.lease,O=f.preconditions;
  const action={receipt:'registrarRecepcion',annul:'anularRecepcion'}[f.purpose];
  requireEvidence(action&&digest(f)===frameHash&&f.schema===1&&actor.uid===f.actorUid&&actor.uid===L.actorUid&&
   L.mode==='user'&&actor.svAccessVersion===f.accessVersion&&f.accessVersion===O['sv_access_resets/'+actor.uid]?.version);
  const profile=O['sv_chat_roles/'+actor.uid],role=O['sv_permisos/'+f.role];
  requireEvidence(profile?.activo===true&&profile.rol===f.role&&role?.indiceRevision===f.permissionRevision&&
   role.indiceModulos?.ordenes===true&&role.acciones?.ordenes?.[action]===true);
  requireEvidence(L.opId==='oc4_'+digest([actor.uid,f.orderKey,f.operationId])&&L.fence&&same(L,O.sv_labor_guard)&&
   f.patch.sv_labor_guard===null&&f.patch['sv_labor_receipts/'+L.opId]?.digest===L.digest);
  for(const [path,value] of Object.entries(O))requireEvidence(same(value,read(path)));
  const rows=leaves(f);
  requireEvidence(Number.isSafeInteger(L.expiresAt)&&L.expiresAt>Date.now());
  return {rows,seal:mac([databaseURL,frameHash,L.fence,L.expiresAt,rows])};
 }
 function verify(current,evidence){requireEvidence(same(current,evidence));}
 function decide(input,actor,read,evidence){
  const current=inspect(input,actor,read);
  verify(current,evidence);
  // Only a necessary predicate from the inspected cut. Unknown is never allow.
  const verdict=current.rows.map(({path})=>({path,status:/^sisventas\/inventario_operativo\/[^/]+\/enCompra$/.test(path)?
   'incompatible-service':'unproven'}));
  return {frameHash:input.frameHash,approved:false,verdict};
 }
 return {inspect,decide,verify};
}
module.exports={demo};
