'use strict';
const flow=require('../../../test/helpers/labor-ui-flow.cjs'),orig=flow.createBackend;
const {createLaborRtdbStore}=require('../../../cotizador/labor-rtdb-store');
let hook;
flow.createBackend=(...args)=>{
 const b=orig(...args);
 for(const method of ['acquire','commit']){
 const fn=b.store[method];
 b.store[method]=async(...args)=>{if(hook)await hook(method,args,b);return fn(...args)}
 }
 return b
};
const {fixture,input}=require('../../../test/helpers/client-address-data.cjs');
flow.createBackend=orig;
module.exports=async function frame(){
 const f=await fixture(),api=f.start(),ticket=api.prepare(input);
 const events=[];
 const store=createLaborRtdbStore({databaseURL:'http://127.0.0.1/?ns=demo-local',accessToken:async()=>'fictional',fetchImpl:async(url,init)=>{
 if(init.method==='GET')return Response.json(new URL(url).pathname.slice(1,-5).split('/').reduce((x,k)=>x?.[decodeURIComponent(k)],f.image)??null); if(!['PUT','PATCH','DELETE'].includes(init.method))throw Error(init.method);
 const identity=JSON.parse(new URL(url).searchParams.get('auth_variable_override'));
 events.push({method:init.method,body:init.body?JSON.parse(init.body):null,identity});
 return new Response(null,{status:200})
 }});
 hook=async(m,args)=>store[m](...args);
 try{await api.confirm(ticket)}finally{hook=null}
 await store.abort(events[0].body);return {before:f.image,after:f.store.image,events,ticket}
}
