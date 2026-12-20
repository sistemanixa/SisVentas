'use strict';
const a=require('node:assert/strict');
const {normalizeRtdb}=require('../../cotizador/payment-membership-index');
const {digest}=require('../../cotizador/labor-guard');
const {run}=require('./f2-chain.cjs');
const {setup}=require('./f8-clients-chain.cjs');
const {connect}=require('./f4-group-authority.cjs');
process.once('message',({key,sessionId})=>{
 require('node:test')('F4 corte tras escritura',async t=>{
  let image=null,pins,review;
  const archiveHost=keys=>{
   pins={};
   for(const [group,entries] of Object.entries(keys)){
    pins[group]=Object.fromEntries(Object.entries(entries).map(([purpose,pub])=>[purpose,pub.export({format:'pem',type:'spki'})]));
   }
   return {key,sessionId,mode:'new'};
  };
  async function request(url,init){
   const revision=image?.revision??0,etag=JSON.stringify(String(revision));
   if(init.method!=='PUT')return Response.json(image,{headers:{etag}});
   if(new Headers(init.headers).get('if-match')!==etag)return Response.json(null,{status:412});
   const next=normalizeRtdb(JSON.parse(init.body));
   a.equal(next.revision,revision+1);
   if(review){
    const entry=next.archive[digest(review.id)];
    a.equal(entry.revision,9);
    a.equal(entry.purpose,'clientDelete');
    a.equal(digest(JSON.parse(entry.backup)),digest(image.data));
    image=next;
    // El anfitrión conserva en memoria el documento y los pines públicos.
    // El proceso de escritura termina antes de entregar acuse al emisor.
    return new Promise(()=>process.send({image,review,pins},e=>process.exit(e?1:76)));
   }
   image=next;
   return Response.json(next);
  }
  await run(t,request,(...args)=>request(...args),{archiveHost,setup,async final({lab,current,keys,saved}){
   a.equal(saved.revision,8);
   const session=()=>({uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1});
   const api=connect({lab,current,session},keys.clientDelete);
   review=await api.preview();
   a.equal(review.counts.credenciales,3);
   await api.confirm(review);
   a.fail('No debía recibirse respuesta');
  }});
 });
});
