'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {fork}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {digest}=require('../cotizador/labor-guard');
const {createAuthority}=require('./helpers/f4-group-authority.cjs');
test('F4 reinicio tras baja sin acuse, sólo recuperar constancia',async t=>{
 const env={FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-19480372-1245'};
 for(const [k,v] of Object.entries(env)){
  const old=process.env[k];process.env[k]=v;
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
 const key=randomBytes(32),sessionId='demo-pagos123';
 t.after(()=>key.fill(0));
 const {image,review,pins}=await new Promise((resolve,reject)=>{
  let output;
  const proc=fork(require.resolve('./helpers/f4-restart-writer.cjs'),[],{
   serialization:'advanced',env:{...process.env,NODE_TEST_CONTEXT:''},windowsHide:true});
  proc.once('error',reject);
  proc.once('message',message=>{output=message;});
  proc.once('exit',code=>code===76&&output?resolve(output):reject(Error('Corte incompleto '+code)));
  proc.send({key,sessionId});
 });
 for(const entries of Object.values(pins))for(const k of Object.keys(entries)){
  entries[k]=require('node:crypto').createPublicKey(entries[k]);
 }
 const revision=9;
 a.equal(image.revision,revision);
 const before=digest(image),session=()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1});
 let reads=0;
 const request=async(url,init)=>{
  a.equal(init.method??'GET','GET');reads++;
  return Response.json(image,{headers:{etag:'"9"'}});
 };
 const current=()=>({uid:'u',svAccessVersion:1});
 const durable={key,sessionId,revision,mode:'recover'};
 const authorize=async({databaseId,revision:requested,uid})=>{
  const cfg=image.data.sv_permisos.admin,profile=image.data.sv_chat_roles[uid],reset=image.data.sv_access_resets[uid];
  return {databaseId,revision,allowed:requested===revision&&profile.activo&&profile.rol==='admin'&&
   cfg.acciones.clientes.eliminar===true&&reset.version===1&&!reset.required,
   actor:{uid,role:profile.rol,permissionRevision:cfg.indiceRevision,accessVersion:reset.version,
    cutId:image.data.sisventas.config.stockFlow.cutId,context:digest([session(),current(),cfg,profile,reset])}};
 };
 const reopen=(options={})=>createAuthority({kind:'v4-fictional',request,current,session,...pins,durable,authorize,...options});
 const api=reopen();
 a.deepEqual(Object.keys(api),['resolve']);
 const ack=await api.resolve(review);
 a.deepEqual(ack,{status:'committed',id:review.id,cutId:9,reviewHash:review.hash,backupHash:review.source,
  receiptHash:digest(image.data.sv_labor_receipts[review.id])});
 a.deepEqual(await reopen().resolve(review),ack);
 a.equal(reads,2);
 let calls=0;
 const denied={code:'F4_REVIEW'};
 await a.rejects(reopen({authorize:async x=>++calls===1?authorize(x):null}).resolve(review),denied);
 a.equal(calls,2);
 await a.rejects(reopen({session:()=>({...session(),sessionId:'otra'})}).resolve(review),denied);
 await a.rejects(reopen({durable:{...durable,sessionId:'demo-otra-sesion'}}).resolve(review),denied);
 await a.rejects(reopen({durable:{...durable,key:randomBytes(32)}}).resolve(review),denied);
 await a.rejects(reopen({request:async()=>Response.json({...image,revision:8},{headers:{etag:'"8"'}})}).resolve(review),denied);
 await a.rejects(reopen({durable:{...durable,revision:10},authorize:async x=>({...await authorize(x),revision:10,allowed:true})}).resolve(review),denied);
 await a.rejects(api.resolve({...review,source:'0'.repeat(64)}),denied);
 a.equal(digest(image),before);
});
