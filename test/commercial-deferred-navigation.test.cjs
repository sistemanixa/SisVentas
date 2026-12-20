'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const flush=()=>new Promise(r=>setImmediate(r));
test('la vuelta al detalle reanuda sólo la lista diferida y conserva las actualizaciones explícitas',async()=>{
 const events={},calls=[],view={};
 let page='page-dashboard',revision=1,start,paint;
 const ctx={document:{hidden:false,addEventListener:(k,f)=>events[k]=f,querySelector:()=>({id:page})},
  navigator:{onLine:true},currentUserUid:'u',currentRole:'vendedor',fbDB:{},
  fbAuth:{currentUser:{uid:'u',getIdToken:async()=>''}},AbortSignal,AbortController,
  SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://demo.invalid'},console,
  fetch:async(url,opts)=>{
   assert.equal(opts.method,'GET');
   const domain=new URL(url).pathname.split('/').pop();calls.push(domain);
   const value=revision;
   return {status:200,ok:true,json:async()=>({ok:true,records:{id:{value}}})};
  }};
 ctx.window=ctx;
 vm.runInNewContext(fs.readFileSync('js/core/commercial-ownership.js','utf8'),ctx);
 const api=ctx.SVCommercialOwnership;
 for(const domain of ['ventas','presupuestos'])api.onValue(domain,s=>{
  view[domain]=s.val().id.value;
  if(domain==='ventas'&&start)paint=performance.now()-start;
 });
 await flush();assert.equal(calls.length,2);
 page='page-presupuestos';revision++;events.visibilitychange();await flush();
 assert.deepEqual(view,{ventas:1,presupuestos:2});
 calls.length=0;start=performance.now();page='page-detalle';events['sisventas:page-changed']();await flush();
 console.log(JSON.stringify({msToSalesCallback:paint,requests:calls}));
 assert.deepEqual(view,{ventas:2,presupuestos:2});
 assert.deepEqual(calls,['ventas']);
 await api.refresh('presupuestos');assert.deepEqual(calls,['ventas','presupuestos']);
});
