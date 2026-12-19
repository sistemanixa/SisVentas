'use strict';
// Only a shared-lab frame. Not an RTDB permission or an HTTP route.
const {sign,verify}=require('node:crypto');
const {isDeepStrictEqual:same}=require('node:util');
const {digest,child,parts}=require('../../cotizador/labor-guard');
const {execute}=require('../../cotizador/purchase-preparation-command-v4');
const kinds=['prepare-sale','save-materials','confirm'];
const check=(ok,reason)=>{if(!ok)throw Error('OC shared '+reason);};
async function build(databaseURL,{revision,data},actor,command,stamp){
 const {operationId,kind:purpose}=command;
 check(kinds.includes(purpose)&&actor.uid==='u'&&actor.svAccessVersion===1,'scope');
 const sessionId=data.sv_purchase_protocol.config.paymentHistorySession;
 const identity={uid:actor.uid,svAccessVersion:actor.svAccessVersion,role:'admin',cutId:'fixture-cut',
  permissionRevision:data.sv_permisos.admin.indiceRevision,sessionId};
 const patch={},old={},read=p=>{
  const v=child(data,parts(p));
  old[p]=v;
  return structuredClone(v);
 };
 const view={read,one:()=>null,close(){}};
 let ack;
 const store={databaseId:'synthetic-A',snapshot:()=>view,atomic:fn=>fn({...view,
  write(p,v){check(!Object.hasOwn(patch,p),'duplicate');patch[p]=v;},
  insert(v){ack=v;}
 })};
 await execute({store,command,sessionId,current:()=>identity,stamp});
 check(ack?.committed&&ack.operationId===operationId,'ack');
 const omitted=[];
 // Keep OLD in the signed frame even when an unchanged destination is elided.
 for(const [p,v] of Object.entries(patch)){
  check(Object.hasOwn(old,p),'missing OLD');
  if(same(old[p],v)){omitted.push(p);delete patch[p];}
 }
 check(Object.keys(patch).length>0&&Object.keys(patch).length<=256,'targets '+Object.keys(patch).length);
 return {schema:1,databaseURL,revision,identity,operationId,purpose,command,stamp,expiresAt:stamp+60000,old,omitted:omitted.sort(),patch,ack};
}
async function issue(lab,actor,command,key){
 const frame=await build(lab.databaseURL,await lab.read(),structuredClone(actor),structuredClone(command),Date.now());
 return {frame,signature:sign(null,Buffer.from(digest(frame)),key).toString('base64')};
}
function submit(lab,actor,command,key){
 const bound=structuredClone(actor),input=structuredClone(command);
 return lab.prepare(snapshot=>issue({databaseURL:lab.databaseURL,read:()=>snapshot},bound,input,key));
}
function validator(publicKeys,pins,databaseURL){
 const keys={};
 for(const kind of kinds){
  const k=publicKeys[kind];
  check(k?.type==='public'&&k.asymmetricKeyType==='ed25519','key');
  const id=k.export({format:'der',type:'spki'}).toString('hex');
  check(!pins.has(id),'reuse');pins.add(id);keys[kind]=k;
 }
 return async({frame,signature},snapshot,actor)=>{
  check(kinds.includes(frame.purpose)&&frame.revision===snapshot.revision&&frame.databaseURL===databaseURL,'scope');
  check(verify(null,Buffer.from(digest(frame)),keys[frame.purpose],Buffer.from(signature,'base64')),'signature');
  check(Number.isSafeInteger(frame.stamp)&&frame.stamp<=Date.now()&&Date.now()<frame.expiresAt,'expiry');
  const expected=await build(databaseURL,snapshot,actor,frame.command,frame.stamp);
  check(same(frame,expected),'contract');
  return expected;
 };
}
module.exports={issue,submit,validator};
