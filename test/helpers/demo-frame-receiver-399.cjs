'use strict';
// Observación síncrona dentro del anfitrión de pruebas. No genera permisos ni transmite.
const {verify,KeyObject}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {observe}=require('./demo-frame-observer-399.cjs');
const check=(ok,reason)=>{if(!ok)throw Object.assign(Error(reason),{code:'SV_DEMO_FRAME_MISMATCH',reason})};
function receiver({databaseURL,purpose,publicKey,current,clients=false}){
 const url=new URL(databaseURL);
 check(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.port&&
  !['4173','8080','8766','53490'].includes(url.port)&&/^demo-[a-z0-9-]+$/.test(url.searchParams.get('ns'))&&
  databaseURL===url.origin+'/?ns='+url.searchParams.get('ns'),'demo');
 check(['receipt','annul','delivery','undoDelivery'].includes(purpose)||(clients&&['clientAddress','clientDelete'].includes(purpose)),'purpose');
 check(publicKey instanceof KeyObject&&publicKey.type==='public'&&publicKey.asymmetricKeyType==='ed25519','authority');
 check(typeof current==='function','session');
 let consumed=false;
 return function inspect(urlInput,init,lockedImage){
  check(!consumed,'duplicate');
  const target=new URL(urlInput);
  check(target.origin===url.origin&&target.pathname==='/.json'&&target.searchParams.getAll('ns').length===1&&
   target.searchParams.get('ns')===url.searchParams.get('ns')&&!target.username&&!target.password&&!target.hash&&init.method==='PATCH','destination');
  const {frame,signature}=structuredClone(init.demoFrame||{});
  check(frame?.purpose===purpose&&typeof signature==='string'&&/^[a-f0-9]{64}$/.test(frame.frameHash),'proof');
  const binding=Buffer.from(JSON.stringify(['demo-joint-exact-v1',databaseURL,frame.frameHash]));
  const bytes=Buffer.from(signature,'base64');
  check(bytes.length===64&&bytes.toString('base64')===signature&&verify(null,binding,publicKey,bytes),'signature');
  const inspectFrame=observe(frame,{clients});
  const claims=structuredClone(current());
  check(claims?.uid===frame.actorUid&&(claims.svAccessVersion??null)===frame.accessVersion,'identity');
  const override=target.searchParams.getAll('auth_variable_override');check(override.length===1,'override');
  const {uid,token}=JSON.parse(override[0]);
  check(uid===claims.uid&&token.svLaborService===true&&token.mode==='commit'&&token.actorUid===uid&&
   token.fence===frame.lease.fence&&token.opId===frame.lease.opId&&token.digest===frame.lease.digest&&
   (token.svAccessVersion??null)===frame.accessVersion,'override');
  const expected=['sv_chat_roles/'+uid,'sv_permisos/'+frame.role,'sv_access_resets/'+uid];
  check(expected.every(p=>Object.hasOwn(frame.preconditions,p)),'authority-old');
  const image=structuredClone(lockedImage),profile=image.sv_chat_roles?.[uid];
  const actor={uid,role:profile?.rol,permissionRevision:image.sv_permisos?.[profile?.rol]?.indiceRevision,accessVersion:claims.svAccessVersion??null};
  const stats=inspectFrame({image,actor,body:JSON.parse(init.body),verifiedHash:frame.frameHash});
  check(!stats.existsOnly&&same(current(),claims),'coverage');
  consumed=true;
  return {...stats,observed:true,transmitted:false};
 };
}
module.exports={receiver};
