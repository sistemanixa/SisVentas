'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../js/core/financial-commands');
const v2={version:2,enabled:true,prepare:true,unlinkPaidSale:true,heldStockReversal:true,installedConsumptionPreserved:true};
const hash='a'.repeat(64);
const dto={ok:true,version:2,mode:'linked',readyForConfirmation:true,ot:{key:'ot',label:'OT ficticia'},sale:{key:'sale',label:'Venta ficticia'},expectedHash:hash,
 stock:{products:1,rows:[{rowKey:'r',productKey:'p',held:2,installed:1,received:3}],returnsHeld:true,preservesInstalled:true},
 budget:{transport:'scoped-admin-sdk',authContextUpperBound:1000,authContextMaxBytes:60000,updateMaxBytes:8388608,withinBudget:true}};
function fixture(capability=v2,preview=dto,{routeMissing=false}={}){
 const calls=[];
 const root={currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async()=>({})},
  fetch:async(url,options)=>{const route=new URL(url).pathname;calls.push([route,JSON.parse(options.body)]);
   if(route==='/laboral/capacidades')return {ok:true,status:200,json:async()=>({ok:true,otDelete:capability})};
   assert.equal(route,'/operaciones/ot/eliminar/preparar');
   if(routeMissing||capability?.version===1)return {ok:false,status:404,json:async()=>({ok:false})};
   if(capability?.enabled!==true||capability?.prepare!==true)return {ok:false,status:503,json:async()=>({ok:false,code:'SV_OT_DELETE_STOCK_NOT_READY'})};
   return {ok:true,status:200,json:async()=>preview};
  }};
 return {root,api:create(root),calls};
}
test('prepara por clave sin guardar y expone sólo datos de confirmación',async()=>{
 const f=fixture(),preview=await f.api.prepareOTDelete('ot');
 assert.deepEqual(preview,{version:2,mode:'linked',otLabel:'OT ficticia',saleLabel:'Venta ficticia',keeperLabel:null,preservesReturned:true,returnsStock:true,preservesInstalled:true});
 assert.deepEqual(f.calls,[['/operaciones/ot/eliminar/preparar',{otKey:'ot'}]]);
 await assert.rejects(f.api.deletePreparedOT({...preview}),{code:'SV_OT_DELETE_SOURCE'});
 f.root.fbAuth.currentUser={uid:'u'};
 await assert.rejects(f.api.deletePreparedOT(preview),{code:'SV_LABOR_SESSION'});
 assert.equal(f.calls.length,1);
});
test('v1 explícita conserva el camino legado y v2 incompleta o denegada falla cerrada',async()=>{
 const legacy=fixture({version:1,enabled:true});
 assert.deepEqual(await legacy.api.prepareOTDelete('ot'),{version:1});
 for(const cap of [{...v2,prepare:false},{...v2,enabled:false}]){
  const f=fixture(cap);await assert.rejects(f.api.prepareOTDelete('ot'));assert.equal(f.calls.length,1);
 }
 const f=fixture(v2,{...dto,ot:{...dto.ot,key:'otra'}});
 await assert.rejects(f.api.prepareOTDelete('ot'));assert.equal(f.calls.length,1);
});
test('cuando vence la espera de Auth no empieza un POST tardío',async()=>{
 const f=fixture(),controller=new AbortController();
 let release,entered;
 const authEntered=new Promise(resolve=>entered=resolve);
 f.root.SVServiceAuth.headers=()=>new Promise(resolve=>{release=resolve;entered();});
 const pending=f.api.prepareOTDelete('ot',{signal:controller.signal});
 await authEntered;
 controller.abort();
 release({});
 await assert.rejects(pending,{name:'AbortError'});
 assert.deepEqual(f.calls,[]);
});
test('el cliente bloquea presupuestos fuera de límite o de otro transporte',async()=>{
 for(const budget of [
  {...dto.budget,authContextUpperBound:60001},
  {...dto.budget,withinBudget:false},
  {...dto.budget,transport:'rest'},
  {...dto.budget,updateMaxBytes:8388609},
  {requestTargetUpperBound:1000,requestTargetMaxBytes:60000,withinBudget:true}
 ]){
  const f=fixture(v2,{...dto,budget});
  await assert.rejects(f.api.prepareOTDelete('ot'),{code:'SV_OT_DELETE_STOCK_NOT_READY'});
  assert.equal(f.calls.length,1);
 }
});

test('la capacidad preparada convive con v1 y nunca retrocede a v1 si está deshabilitada o es inválida',async()=>{
 for(const prepared of [v2,{...v2,enabled:false},null,{version:7,enabled:true}]){
  const f=fixture({version:1,enabled:true},dto,{routeMissing:true}),fetch=f.root.fetch;
  f.root.fetch=async(url,options)=>{
   const response=await fetch(url,options);
   if(new URL(url).pathname!=='/laboral/capacidades')return response;
   const legacy=await response.json();
   assert.deepEqual(legacy.otDelete,{version:1,enabled:true});
   return {...response,json:async()=>({...legacy,otDeletePrepared:prepared})};
  };
  await assert.rejects(f.api.prepareOTDelete('ot'));assert.equal(f.calls.length,2);
 }
});
test('standalone y reclamo explícito conservan sus respectivos modos',async()=>{
 const standalone=fixture(v2,{...dto,mode:'standalone',sale:null});
 assert.equal((await standalone.api.prepareOTDelete('ot')).saleLabel,null);
 const claim=fixture(v2,{...dto,mode:'legacy-claim',sale:null,readyForConfirmation:false,legacy:{kind:'claim-detach',otKey:'ot'}});
 assert.deepEqual(await claim.api.prepareOTDelete('ot'),{version:2,mode:'legacy-claim'});
 const invalid=fixture(v2,{...dto,mode:'legacy-claim',readyForConfirmation:false,legacy:{kind:'claim-detach',otKey:'otra'}});
 await assert.rejects(invalid.api.prepareOTDelete('ot'));
});
test('la duplicada sólo envía DELETE después del ACK exacto y los comandos tienen IDs distintos',async()=>{
 const keeperHash='b'.repeat(64),keepKey='keeper',crypto=require('node:crypto');
 const prepared={...dto,mode:'duplicate-keeper',keeper:{key:keepKey,label:'OT a conservar',expectedHash:keeperHash},
  relink:{kind:'preserve-existing-keeper',removeKey:'ot',keepKey,expectedRemoveHash:hash,expectedKeepHash:keeperHash}};
 for(const outcome of ['ack','mismatch','lost']){
  const f=fixture(v2,prepared),fetch=f.root.fetch;
  f.root.crypto={subtle:crypto.webcrypto.subtle,randomUUID:crypto.randomUUID};
  f.root.SVLaborWriteRecovery={assertAvailable(){},execute:async(_receipt,send)=>send()};
  f.root.fetch=async(url,options)=>{
   const route=new URL(url).pathname,body=JSON.parse(options.body);
   if(route==='/laboral/capacidades')return {ok:true,status:200,json:async()=>({ok:true,otDelete:v2,payments:{version:1,enabled:true},adminExpense:{version:1,enabled:true}})};
   if(route.endsWith('/preparar'))return fetch(url,options);
   f.calls.push([route,body]);
   if(route.endsWith('/conservar-vinculo')&&outcome==='lost')throw Error('ACK perdido');
   return {ok:true,status:200,json:async()=>({ok:true,committed:true,removeKey:'ot',keepKey,saleKey:outcome==='mismatch'?'otra':'sale',otKey:'ot'})};
  };
  const preview=await f.api.prepareOTDelete('ot');
  assert.equal(preview.keeperLabel,'OT a conservar');
  if(outcome==='ack')assert.deepEqual(await f.api.deletePreparedOT(preview),{otKey:'ot'});
  else await assert.rejects(f.api.deletePreparedOT(preview));
  const writes=f.calls.filter(([route])=>!route.endsWith('/preparar'));
  assert.equal(writes.length,outcome==='ack'?2:1);
  const [[relinkRoute,relinkBody]]=writes;
  assert.match(relinkRoute,/conservar-vinculo$/);
  assert.deepEqual(Object.keys(relinkBody).sort(),['expectedKeepHash','expectedRemoveHash','id','keepKey','removeKey']);
  if(outcome==='ack'){
   const [route,{id,...body}]=writes[1];
   assert.match(route,/\/eliminar$/);assert.notEqual(id,relinkBody.id);
   assert.deepEqual(body,{otKey:'ot',expectedHash:hash});
  }
 }
});
test('la confirmación v2 consulta capacidad fresca aunque la sesión tenga v1 en caché',async()=>{
 const crypto=require('node:crypto');
 for(const enabledAtCommit of [true,false]){
  const f=fixture(),fetch=f.root.fetch;
  let capability={version:1,enabled:true},checks=0,deletes=0;
  f.root.crypto={subtle:crypto.webcrypto.subtle,randomUUID:crypto.randomUUID};
  f.root.SVLaborWriteRecovery={assertAvailable(){throw Error('Fixture sólo carga la caché v1');},execute:async(_receipt,send)=>send()};
  f.root.fetch=async(url,options)=>{
   const route=new URL(url).pathname;
   if(route==='/laboral/capacidades'){
    checks++;
    return {ok:true,status:200,json:async()=>({ok:true,otDelete:capability,payments:{version:1,enabled:true},adminExpense:{version:1,enabled:true}})};
   }
   if(route.endsWith('/preparar'))return fetch(url,options);
   assert.equal(route,'/operaciones/ot/eliminar');deletes++;
   return {ok:true,status:200,json:async()=>({ok:true,committed:true,otKey:'ot'})};
  };
  await assert.rejects(f.api.deleteOT({fbKey:'warm'}),/sólo carga la caché v1/);
  assert.equal(checks,1);assert.equal(deletes,0);
  capability=v2;
  const preview=await f.api.prepareOTDelete('ot');assert.equal(checks,1);
  capability={...v2,enabled:enabledAtCommit};
  f.root.SVLaborWriteRecovery.assertAvailable=()=>{};
  const result=await f.api.deletePreparedOT(preview);
  assert.equal(checks,2);assert.equal(deletes,enabledAtCommit?1:0);
  assert.deepEqual(result,enabledAtCommit?{otKey:'ot'}:null);
  assert.equal(checks,2);
 }
});
