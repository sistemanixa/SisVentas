'use strict';
const a=require('node:assert/strict'),{createPublicKey}=require('node:crypto');
const {endpoint}=require('./shared-rtdb-lab.cjs');
const {digest}=require('../../cotizador/labor-guard');
const {createAuthority}=require('./f4-group-authority.cjs');
process.once('message',async({key,sessionId,review,pins,expected})=>{
 try{
  const target=endpoint(),revision=9;
  const session=()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1});
  const current=()=>({uid:'u',svAccessVersion:1});
  for(const entries of Object.values(pins))for(const purpose of Object.keys(entries))
   entries[purpose]=createPublicKey(entries[purpose]);
  let reads=0,checks=0,receiptHash,etag;
  async function request(url,init={}){
   a.equal(url,target);a.equal(init.method??'GET','GET');a.equal(init.body,undefined);
   reads++;
   const r=await fetch(target,{...init,redirect:'error',headers:{'X-Firebase-ETag':'true'},signal:AbortSignal.timeout(15000)});
   a.equal(r.status,200);const tag=r.headers.get('etag');a.ok(tag);etag??=tag;a.equal(tag,etag);
   return r;
  }
  async function authorize({databaseId,revision:requested,uid}){
   const image=await (await request(target)).json();checks++;
   a.equal(digest(image),expected);a.equal(image.revision,revision);
   a.equal(Object.keys(image.archive).length,8);
   const cfg=image.data.sv_permisos.admin,profile=image.data.sv_chat_roles[uid],reset=image.data.sv_access_resets[uid];
   receiptHash=digest(image.data.sv_labor_receipts[review.id]);
   return {databaseId,revision,allowed:databaseId===new URL(target).searchParams.get('ns')&&
    requested===revision&&profile.activo===true&&profile.rol==='admin'&&
    cfg.acciones.clientes.eliminar===true&&reset.version===1&&!reset.required,
    actor:{uid,role:profile.rol,permissionRevision:cfg.indiceRevision,accessVersion:reset.version,
     cutId:image.data.sisventas.config.stockFlow.cutId,context:digest([session(),current(),cfg,profile,reset])}};
  }
  const api=createAuthority({kind:'v4-fictional',request,current,session,...pins,
   durable:{key,sessionId,revision,mode:'recover'},authorize});
  a.deepEqual(Object.keys(api),['resolve']);
  const result=await api.resolve(review);
  a.deepEqual(result,{status:'committed',id:review.id,cutId:9,reviewHash:review.hash,backupHash:review.source,receiptHash});
  a.equal(checks,2);a.equal(reads,3);
  process.send({reads,checks,revision,committed:true},err=>process.exit(err?1:0));
 }catch(e){console.error('recovery',e.code||e.name);process.exitCode=1;process.disconnect();}
 finally{key.fill(0);}
});
