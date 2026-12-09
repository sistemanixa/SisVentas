'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {create}=require('../js/core/product-picker-remote');
function fixture(fetchImpl,headers=async()=>({Authorization:'Bearer ficticio'}),requestMs){
  return create({baseUrl:'https://fixture.invalid',searchPath:'/picker/search',verifyPath:'/picker/verify',
    projectContext:(_consumer,options)=>({currency:options.currency,...(options.brand?{brand:options.brand}:{})}),fetchImpl,headers,requestMs});
}
const context={authority:{uid:'not-forwarded'},options:{currency:'ARS',unrelated:'not-forwarded'}};
test('POST autorizado transmite sólo el contexto proyectado y propaga el límite y señal',async()=>{
  const calls=[],controller=new AbortController(),signal=controller.signal;
  const remote=fixture(async(url,init)=>{calls.push({url,init});return Response.json({ok:true,items:[],nextCursor:null});});
  assert.deepEqual(await remote.search({consumer:'fixture',context,query:'P',cursor:null,limit:25,filters:{brand:'HIKVISION'},signal}),{items:[],nextCursor:null});
  controller.abort();
  assert.equal(calls[0].init.signal.aborted,true);
  assert.deepEqual(JSON.parse(calls[0].init.body),{consumer:'fixture',context:{currency:'ARS',brand:'HIKVISION'},query:'P',cursor:null,limit:25});
  assert.equal(calls[0].init.redirect,'error');assert.equal(calls[0].init.cache,'no-store');
});
test('una sesión retirada mientras se esperan credenciales no envía otro POST',async()=>{
  const controller=new AbortController();let release;
  const auth=new Promise(resolve=>release=resolve);
  const remote=fixture(()=>assert.fail('POST tardío'),()=>auth);
  const task=remote.verify({consumer:'fixture',context,productKey:'p',signal:controller.signal});
  controller.abort();release({});
  await assert.rejects(task,{name:'AbortError'});
});
test('una lectura denegada con respuesta no JSON usa un error local',async()=>{
  const remote=fixture(async()=>new Response('mensaje privado',{status:403}));
  await assert.rejects(remote.verify({consumer:'fixture',context,productKey:'p'}),/autorizada/);
});
test('los códigos conocidos se exponen sin copiar detalles del servidor',async()=>{
  const request={consumer:'fixture',context,productKey:'p'};
  const remote=fixture(async()=>Response.json({ok:false,code:'SV_PRODUCT_PICKER_PRICE',message:'<b>privado</b>',stack:'interno'},{status:422}));
  await assert.rejects(remote.verify(request),error=>error.code==='SV_PRODUCT_PICKER_PRICE'&&!/privado|interno/.test(error.message));
  const unknown=fixture(async()=>Response.json({code:'__proto__',message:'secret'},{status:422}));
  await assert.rejects(unknown.verify(request),{code:'SV_PRODUCT_PICKER_REMOTE'});
  const mismatched=fixture(async()=>Response.json({code:'SV_PRODUCT_PICKER_PRICE'},{status:401}));
  await assert.rejects(mismatched.verify(request),{code:'SV_PRODUCT_PICKER_DENIED'});
  const large=fixture(async()=>Response.json({code:'SV_PRODUCT_PICKER_PRICE',message:'x'.repeat(256*1024)},{status:422}));
  await assert.rejects(large.verify(request),/tamaño/);
});
test('el plazo incluye credenciales pendientes y bloquea un POST tardío',async()=>{
  let release;
  const auth=new Promise(resolve=>{release=resolve;});
  const remote=fixture(()=>assert.fail('POST después del plazo'),()=>auth,5);
  await assert.rejects(remote.verify({consumer:'fixture',context,productKey:'p'}),{code:'PRODUCT_QUERY_TIMEOUT'});
  release({});
});
test('el plazo también interrumpe un cuerpo que nunca termina',async()=>{
  let canceled=false;
  const body=new ReadableStream({cancel(){canceled=true;}});
  const remote=fixture(async()=>new Response(body,{headers:{'content-type':'application/json'}}),undefined,20);
  await assert.rejects(remote.verify({consumer:'fixture',context,productKey:'p'}),{code:'PRODUCT_QUERY_TIMEOUT'});
  assert.equal(canceled,true);
});
test('rechaza tipos incorrectos y cuerpos grandes sin confiar en Content-Length',async()=>{
  const request={consumer:'fixture',context,productKey:'p'};
  await assert.rejects(fixture(async()=>new Response('{}')).verify(request),/respuesta/);
  const big=fixture(async()=>Response.json({ok:true,extra:'x'.repeat(256*1024)}));
  await assert.rejects(big.verify(request),/tamaño/);
});
test('referencia OT usa el transporte autenticado con OT y renglón exactos',async()=>{
  const view={otKey:'ot1',rowIndex:0,productKey:'p',code:'P',name:'Producto',unit:'Unidad',quantity:2,
    expectedOTHash:'a'.repeat(64),expectedProductHash:'b'.repeat(64),expectedSaleHash:'c'.repeat(64),expectedUnitPrice:100};
  let calls=0;
  const remote=fixture(async(url,init)=>{
    calls++;
    assert.equal(url,'https://fixture.invalid/productos/selector/referencia-ot');
    assert.equal(init.headers.Authorization,'Bearer ficticio');
    assert.deepEqual(JSON.parse(init.body),{otKey:'ot1',rowIndex:0});
    return Response.json({ok:true,...view});
  });
  assert.deepEqual(await remote.referenceOT({otKey:'ot1',rowIndex:0,extra:'ignored'}),view);
  await assert.rejects(remote.referenceOT({otKey:'ot1',rowIndex:-1}),/inválida/);
  assert.equal(calls,1);
});
test('referencia OT rechaza otra fila y respeta la cancelación durante autenticación',async()=>{
  const wrong=fixture(async()=>Response.json({ok:true,otKey:'ot1',rowIndex:1}));
  await assert.rejects(wrong.referenceOT({otKey:'ot1',rowIndex:0}),/no corresponde/);
  const pending=fixture(()=>assert.fail('POST tardío'),()=>new Promise(()=>{}));
  const controller=new AbortController();
  const task=pending.referenceOT({otKey:'ot1',rowIndex:0,signal:controller.signal});
  controller.abort();
  await assert.rejects(task,{name:'AbortError'});
});
