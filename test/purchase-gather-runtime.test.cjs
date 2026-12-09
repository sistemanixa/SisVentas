'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {create}=require('../js/modules/purchase-gather-runtime');
const gather=require('../js/modules/purchase-gather-sources');
const binding=require('../js/core/purchase-gather-binding');
const hash='a'.repeat(64);
const sale={kind:'sale',key:'v1',sourceHash:hash};
const budget={kind:'budget',key:'p1',sourceHash:hash};
function fixture(respond,options={}){
  const requests=[],writes=[],headers=[];
  const root={SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},fbAuth:{currentUser:{uid:'actor'}},
    currentUserUid:'actor',currentRole:'admin',_svOperacionesSesionEpoch:1,permisoModulo:()=>true,PERMISOS_ROLES:{admin:{indiceRevision:2}},
    SVPurchaseGatherSources:gather,SVPurchaseGatherBinding:binding,
    SVPurchaseCommercial:{async gatherSources(input){writes.push(input);return {committed:true,operationId:'fixture_op'};}},
    SVServiceAuth:{async headers(input){headers.push(input);return {...input,Authorization:'Bearer fixture'};}}};
  const source=create({root,fetchImpl:async(url,init)=>{
    requests.push({url,path:new URL(url).pathname,body:JSON.parse(init.body),auth:init.headers.Authorization});
    return respond(url,init);
  },...options});
  return {source,requests,writes,headers,root};
}
test('componer es pasivo y la venta única usa sólo el endpoint de reutilización',async()=>{
  const f=fixture(()=>Response.json({ok:true,committed:true,reused:true,preparationKey:'old',preparationHash:hash}));
  assert.equal(f.source.available(),true);
  assert.deepEqual([f.requests.length,f.headers.length,f.writes.length],[0,0,0]);
  const result=await f.source.apply({preparationKey:null,expectedPreparationHash:null,sources:[sale]});
  assert.equal(result.preparationKey,'old');
  assert.deepEqual(f.requests,[{url:'https://fixture.invalid/compras/reunir/reutilizar',path:'/compras/reunir/reutilizar',body:{source:sale},auth:'Bearer fixture'}]);
  assert.equal(f.writes.length,0);
});
test('listar preserva el ámbito y confirmar presupuesto usa sólo el writer comercial',async()=>{
  const f=fixture(()=>Response.json({ok:true,items:[{source:{kind:'budget',key:'p1'},label:'Ppto',detail:'Stock',sourceHash:hash}],nextCursor:null,preparationHash:hash}));
  const list=await f.source.list({kind:'budget',preparationKey:'prep',cursor:null,limit:25});
  assert.equal(list.preparationHash,hash);
  assert.deepEqual(f.requests[0].body,{kind:'budget',preparationKey:'prep',cursor:null,limit:25});
  const input={preparationKey:'prep',expectedPreparationHash:hash,sources:[budget]};
  assert.equal((await f.source.apply(input)).preparationKey,'prep');
  assert.deepEqual(f.writes,[input]);
  assert.equal(f.requests.length,1);
});
test('403 no reintenta ni usa el writer y no expone el mensaje remoto',async()=>{
  const f=fixture(()=>Response.json({message:'private'},{status:403}));
  await assert.rejects(f.source.list({kind:'sale',cursor:null,limit:25}),error=>/sesión o permiso/.test(error.message)&&!/private/.test(error.message));
  assert.equal(f.requests.length,1);
  assert.equal(f.writes.length,0);
});
test('cancelación y cambio de sesión mientras se esperan credenciales no hacen POST',async()=>{
  const f=fixture(()=>assert.fail('POST tardío'));
  let release;
  const controller=new AbortController();
  f.root.SVServiceAuth.headers=()=>new Promise(resolve=>{release=resolve;});
  const pending=f.source.list({kind:'sale',limit:25,signal:controller.signal});
  controller.abort();release({});
  await assert.rejects(pending,{name:'AbortError'});
  const stale=f.source.list({kind:'sale',limit:25});
  f.root._svOperacionesSesionEpoch++;release({});
  await assert.rejects(stale,/sesión/);
  assert.deepEqual([f.requests.length,f.writes.length],[0,0]);
});
test('el plazo cubre el body y el esquema rechaza campo imprevisto',async()=>{
  const stalled=fixture(()=>new Response(new ReadableStream(),{headers:{'content-type':'application/json'}}),{requestMs:12});
  await assert.rejects(stalled.source.list({kind:'sale',limit:25}),/demoró/);
  const open=fixture(()=>Response.json({ok:true,items:[],nextCursor:null,extra:true}));
  await assert.rejects(open.source.list({kind:'sale',limit:25}),/no confirmó/);
});
