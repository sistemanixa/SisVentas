'use strict';
// Test only. Bind the browser transaction to the same ephemeral tree as fixture-read.
const a=require('node:assert/strict');
const {isDeepStrictEqual:same}=require('node:util');
const {apply}=require('./labor-ui-flow.cjs');
const {normalizeRtdb}=require('../../cotizador/payment-membership-index');

function create(b){
 const commits=[];
 async function compare({path,actual,next,uid}){
  const match=/^sv_borradores\/u\/([0-9]+-[a-z0-9]+)$/.exec(path);
  a.ok(match);a.equal(uid,'u');
  const actor=await b.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
  a.equal(actor.uid,uid);a.equal(b.get('sv_chat_roles/u/activo'),true);
  a.equal(next.id,match[1]);a.ok(Number.isSafeInteger(next.updated));
  if(next.deleted===true)a.deepEqual(Object.keys(next).sort(),['deleted','id','updated']);
  else {a.equal(next.schema,1);a.ok(['presupuesto','venta'].includes(next.kind));a.ok(next.data);}
  const value=normalizeRtdb(next);
  const current=b.get(path);
  if(!same(current,actual))return {committed:false,value:current};
  apply(b.state,{[path]:value});
  commits.push({path,deleted:value.deleted===true});
  return {committed:true,value:b.get(path)};
 }
 return {commits,compare};
}

// Serialized only in the opt-in F8 page. Keep the original SDK dispatcher for counters.
async function transaction(ref,transform,options){
 if(options?.applyLocally!==false||fbAuth.currentUser?.uid!=='u'||currentUserUid!=='u')throw Error('Unexpected draft context');
 const user=fbAuth.currentUser,db=fbDB;
 const actual=(await fbGet(ref)).val();
 if(user!==fbAuth.currentUser||currentUserUid!==user.uid||db!==fbDB)throw Error('Draft session changed');
 const next=transform(structuredClone(actual));
 if(next===undefined)return {committed:false,snapshot:snapshot(actual)};
 const result=await f8DraftCompare({path:ref.path,actual,next,uid:user.uid});
 return {committed:result.committed,snapshot:snapshot(result.value)};
}
function install(source){
 const entry='runTransaction:async(ref,transform)=>{';
 a.equal(source.split(entry).length,2);
 return source.replace(entry,()=>"runTransaction:async(ref,transform,options)=>{if(ref.path.startsWith('sv_borradores/'))return ("+transaction.toString()+")(ref,transform,options);");
}
module.exports={create,install,transaction};
