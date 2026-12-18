'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{generateKeyPairSync}=require('node:crypto');
const {createLab}=require('./helpers/shared-rtdb-lab.cjs');
const purposes=['receipt','annul','delivery','undoDelivery','clientAddress','clientDelete'];
const keys=()=>Object.fromEntries(purposes.map(k=>[k,generateKeyPairSync('ed25519').publicKey]));
function context(t){
 const env={FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:15555',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0000'};
 for(const [k,v] of Object.entries(env)){
  const old=process.env[k];
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old});
  process.env[k]=v;
 }
 const actor={uid:'u',svAccessVersion:1},publicKeys=keys();
 const current=()=>actor;
 let raw=null,puts=0;
 async function request(url,o){
  a.equal(url,'http://127.0.0.1:15555/shared.json?ns=demo-joint-00000000-0000');
  a.equal(o.redirect,'error');a.equal(new Headers(o.headers).has('authorization'),false);
  if(o.method==='PUT'){
   a.equal(o.headers['If-Match'],'"'+puts+'"');
   puts++;raw=JSON.parse(o.body);
  }
  return Response.json(raw,{headers:{ETag:'"'+puts+'"'}});
 }
 const initial={sv_chat_roles:{u:{activo:true,rol:'admin'}},sv_access_resets:{u:{version:1}},
  sisventas:{config:{stockFlow:{ready:true,cutId:'fixture-cut'}}},sv_client_history:{v1:{state:{ready:true}}},
  sv_sale_financial_dependencies:{v1:{coverage:{ready:true,unresolved:0}}},sv_sale_delete_relations:{v1:{coverage:{ready:true}}}};
 return {cfg:{request,current,publicKeys},initial,actor,raw:()=>raw,puts:()=>puts};
}
test('sólo demo, identidad fija y claves públicas independientes',t=>{
 const {cfg,actor}=context(t);
 const publicKeys={...cfg.publicKeys,clientAddress:cfg.publicKeys.receipt};
 a.throws(()=>createLab({...cfg,publicKeys}),{reason:'authority'});
 actor.svAccessVersion=8;a.throws(()=>createLab(cfg),{reason:'actor'});
 process.env.FIREBASE_DATABASE_EMULATOR_HOST='127.0.0.1:8080';
 a.throws(()=>createLab(cfg),{reason:'port'});
});
test('perfil inactivo, otro rol y otra revisión se rechazan sin sembrar',async t=>{
 const {cfg,initial,puts}=context(t),lab=createLab(cfg);
 for(const f of [x=>x.sv_chat_roles.u.activo=false,x=>x.sv_chat_roles.u.rol='otra',x=>x.sv_access_resets.u.required=true,x=>x.sv_access_resets.u.version=2]){
  const data=structuredClone(initial);f(data);
  await a.rejects(lab.seed(data),{reason:'profile'});
 }
 a.equal(puts(),0);
});
test('una siembra, sin lectura o recuperación desde otra sesión, sello de revisión',async t=>{
 const {cfg,initial,actor,raw,puts}=context(t),lab=createLab(cfg);
 await lab.seed(initial);await a.rejects(lab.seed(initial),{reason:'duplicate-seed'});
 await a.rejects(createLab(cfg).seed(initial),{reason:'occupied'});
 actor.uid='v';await a.rejects(lab.read(),{reason:'session'});await a.rejects(lab.recover('x'),{reason:'session'});
 actor.uid='u';raw().revision++;await a.rejects(lab.read(),{reason:'seal'});a.equal(puts(),1);
});
