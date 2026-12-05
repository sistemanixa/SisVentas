'use strict';
const assert=require('node:assert/strict');
// Only the preexisting self-presence protocol of the full-index fixture. This
// classifier does not execute, authorize or emulate any SDK write.
module.exports=function classify({registrations,attempts,writes}){
 const refs=new Map(),counts=new Map();
 for(const r of registrations){
  assert.equal(r.uid,'u');assert.ok(['admin','tecnico'].includes(r.role));
  assert.match(r.sessionId,/^[a-z0-9]{1,13}_[a-z0-9]{1,8}$/);
  const prefix='sv_chat_presencia/u/cx2_'+r.sessionId+'_';assert.ok(r.path.startsWith(prefix));
  assert.match(r.path.slice(prefix.length),/^[a-z0-9]{1,13}_[a-z0-9]{1,8}_[1-9][0-9]*$/);
  assert.ok(Number.isSafeInteger(r.at)&&r.at>0);assert.ok(!refs.has(r.path));refs.set(r.path,r);
 }
 let sets=0,removes=0;
 for(const a of attempts){
  assert.ok(['set','remove'].includes(a.method));assert.equal(a.authUid,'u');
  const args=a.args;assert.ok(Array.isArray(args));assert.equal(args.length,a.method==='set'?2:1);
  const ref=args[0],r=refs.get(ref?.path);assert.ok(r,'unregistered presence path');assert.equal(ref.key,ref.path.split('/').at(-1));
  assert.ok(Number.isSafeInteger(a.at)&&a.at>=r.at);
  const n=counts.get(ref.path)||{set:0,remove:0};assert.equal(n[a.method],0,'duplicate presence attempt');n[a.method]++;counts.set(ref.path,n);
  if(a.method==='set'){
   assert.equal(a.uid,'u');const value=args[1];assert.ok(value&&typeof value==='object');
   assert.deepEqual(Object.keys(value).sort(),['nombre','online','rol','uid','ultimaConexion'].sort());
   assert.equal(value.uid,'u');assert.equal(value.nombre,'Persona ficticia A');assert.equal(value.rol,r.role);assert.equal(value.online,true);
   assert.ok(Number.isSafeInteger(value.ultimaConexion)&&value.ultimaConexion>=r.at&&value.ultimaConexion<=a.at);sets++;
  }else{assert.ok(['u',''].includes(a.uid));assert.equal(n.set,1,'cleanup without a known blocked set');removes++;}
 }
 // Any other transport call, including update/push or a business write, fails.
 assert.deepEqual(writes,attempts.map(a=>a.args));
 return {presenceAttempts:attempts.length,presenceSets:sets,presenceRemoves:removes,businessWrites:0};
};
