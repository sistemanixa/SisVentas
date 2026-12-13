'use strict';
const Authority=require('./purchase-commercial-authority');
const {isDeepStrictEqual:same}=require('node:util');
const fail=()=>Object.assign(Error('No se pudo acreditar la identidad o la acción actual de la orden.'),{code:'SV_PURCHASE_AUTH_CHANGED',statusCode:403});
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
function identity(actor,uid){
 if(!actor||actor.uid!==uid||actor.claims?.uid!==uid||actor.viewing||actor.realUid&&actor.realUid!==uid||actor.claims.svPasswordChangeRequired===true)throw fail();
 return{uid,accessVersion:actor.claims.svAccessVersion??null};
}
function create({readFresh,authenticatedActor,kind='receipt'}={}){
 if(typeof readFresh!=='function'||typeof authenticatedActor!=='function'||!['receipt','order-cancel-received'].includes(kind))throw fail();
 async function authorize({uid,orderKey,operationId}={}){
  if(!key(uid)||!key(orderKey)||!key(operationId))throw fail();
  const initial=identity(await authenticatedActor(),uid),preconditions={};
  const profilePath='sv_chat_roles/'+uid,profile=await readFresh(profilePath);
  if(profile?.activo!==true||!key(profile.rol))throw fail();preconditions[profilePath]=structuredClone(profile);
  const paths=new Set([profilePath,'sv_permisos/'+profile.rol,'sv_access_resets/'+uid]);
  async function read(path){if(!paths.has(path))throw fail();if(!Object.hasOwn(preconditions,path)){
   const value=await readFresh(path);if(value===undefined)throw fail();preconditions[path]=structuredClone(value);
  }return structuredClone(preconditions[path]);}
  const cfg=await read('sv_permisos/'+profile.rol);
  if(!Number.isSafeInteger(cfg?.indiceRevision)||cfg.indiceRevision<0)throw fail();
  await Authority.readAuthority({read,request:{actorUid:uid,role:profile.rol,permissionRevision:cfg.indiceRevision,accessVersion:initial.accessVersion,kind,input:{orderKey},operationId}});
  if(!same(initial,identity(await authenticatedActor(),uid)))throw fail();
  return{uid,preconditions:structuredClone(preconditions)};
 }
 return Object.freeze({authorize});
}
module.exports=Object.freeze({create});
