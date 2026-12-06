'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../js/core/financial-commands');
test('Response real 404 consumida permite sólo fallback legacy v1 explícito sin comandos',async()=>{
 const calls=[],responses=[];
 const root={currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({})},fetch:async(url,options)=>{
  const route=new URL(url).pathname;calls.push({route,method:options.method,body:JSON.parse(options.body)});
  let response;
  if(route==='/operaciones/ot/eliminar/preparar')response=Response.json({ok:false,code:'ROUTE_MISSING'},{status:404});
  else{assert.equal(route,'/laboral/capacidades');response=Response.json({ok:true,otDelete:{version:1,enabled:true}});}
  responses.push(response);return response;
 }};
 assert.deepEqual(await create(root).prepareOTDelete('ot'),{version:1});
 assert.deepEqual(calls,[{route:'/operaciones/ot/eliminar/preparar',method:'POST',body:{otKey:'ot'}},{route:'/laboral/capacidades',method:'POST',body:{}}]);
 assert(responses.every(r=>r instanceof Response&&r.bodyUsed));
 assert.equal(calls.filter(c=>c.route==='/operaciones/ot/eliminar').length,0);
});
