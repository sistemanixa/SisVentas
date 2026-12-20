'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/oc-approved-resolve.fixture.cjs');
const config='sv_purchase_protocol/config';
async function setup(t){
 const f=await create({cleanStock:true});t.after(()=>f.close());
 const client=f.ui.window,reads=[],user=client.fbAuth.currentUser;
 const sdk={...f.sdk,get:async r=>{
  reads.push(r.path);
  if(r.path===config&&state.onProtocol)state.onProtocol();
  if(r.path===config&&state.off)return {val:()=>({schema:1,approvalSchema:2,ready:false})};
  return f.sdk.get(r);
 }};
 const state={reads,client,f,tokens:0};
 const token=user.getIdTokenResult.bind(user);
 user.getIdTokenResult=async()=>{state.tokens++;state.onToken?.();return token();};
 const api=require('../js/core/purchase-commercial').create(client);api.install(sdk);
 return {...state,state,api};
}
test('sin pendiente, verifica identidad y conserva los controles de captura y envío',async t=>{
 const {api,reads,state,f}=await setup(t);
 a.equal((await api.resolveReceipt('o')).status,'none');
 const snapshot=await api.capture('sisventas/ordenes/o');
 const sent=api.execute('receipt',{orderKey:'o',lines:[{index:0,quantity:1,unitCost:20,providerKey:'fixture'}]},snapshot);
 await Promise.race([sent,f.reached]);await f.project();await sent;
 console.log('SDK GET',reads,'token checks',state.tokens);
 a.equal(state.tokens,2);a.deepEqual(reads,[config,'sisventas/ordenes/o',config]);
 a.equal(f.sdkWrites.length,2);a.equal(f.get('sisventas/inventario_operativo/P/general'),11);
 a.equal(f.get('sisventas/ordenes/o/items/0/costoRealAcumulado'),20);
});
test('cambio de rol al resolver sin pendiente invalida la sesión',async t=>{
 const {api,state,client,f}=await setup(t);queueMicrotask(()=>{client.currentRole='otro'});
 await a.rejects(api.resolveReceipt('o'),{code:'SV_PURCHASE_SESSION'});a.equal(f.sdkWrites.length,0);
});
test('protocolo apagado al confirmar no escribe',async t=>{
 const {api,state,f}=await setup(t);const snap=await api.capture('sisventas/ordenes/o');state.off=true;
 await a.rejects(api.execute('receipt',{orderKey:'o'},snap),{code:'SV_PURCHASE_NOT_READY'});a.equal(f.sdkWrites.length,0);
});
test('revocación dentro de la lectura de protocolo final no escribe',async t=>{
 const {api,state,client,f}=await setup(t);const snap=await api.capture('sisventas/ordenes/o');
 state.onProtocol=()=>{client.PERMISOS_ROLES.admin.indiceRevision++};
 await a.rejects(api.execute('receipt',{orderKey:'o'},snap),{code:'SV_PURCHASE_SESSION'});a.equal(f.sdkWrites.length,0);
});
test('pendiente auténtico requiere protocolo vigente incluso al resolver',async t=>{
 const {api,state,client,f,reads}=await setup(t);state.off=true;
 const k='sv:purchase:commercial:v2:'+encodeURIComponent('https://purchase-fixture.invalid')+':u';
 const raw=JSON.stringify({kind:'receipt',phase:'committing',operationId:'fictional_pending',input:{orderKey:'o'}});
 client.sessionStorage.setItem(k,raw);
 await a.rejects(api.resolveReceipt('o'),{code:'SV_PURCHASE_NOT_READY'});a.deepEqual(reads,[config]);
 a.equal(client.sessionStorage.getItem(k),raw);a.equal(f.sdkWrites.length,0);
});
test('sin intento no declara disponibilidad: captura sigue bloqueada si protocolo está apagado',async t=>{
 const {api,state,f,reads}=await setup(t);state.off=true;
 a.equal((await api.resolveReceipt('o')).status,'none');a.deepEqual(reads,[]);a.equal(state.tokens,0);
 await a.rejects(api.capture('sisventas/ordenes/o'),{code:'SV_PURCHASE_NOT_READY'});
 a.deepEqual(reads,[config]);a.equal(f.sdkWrites.length,0);
});
test('intento anterior sin base mantiene bloqueo y no se convierte en ausencia',async t=>{
 const {api,client,f}=await setup(t);
 client.sessionStorage.setItem('sv:purchase:commercial:u','{}');
 await a.rejects(api.resolveReceipt('o'),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});
 a.equal(f.sdkWrites.length,0);
});
for(const [label,mutate] of [
 ['permisos',c=>c.PERMISOS_ROLES.admin.indiceRevision++],
 ['época',c=>c._svOperacionesSesionEpoch=(c._svOperacionesSesionEpoch||0)+1],
 ['usuario',c=>c.fbAuth.currentUser={...c.fbAuth.currentUser}],
 ['base',c=>c.fbDB={...c.fbDB}],
 ['suplantación',c=>c._impersonacionOriginal=true],
 ['nuevo pendiente',c=>c.sessionStorage.setItem('sv:purchase:commercial:u','{}')]
]){
 test('consulta local sin pendiente se invalida por cambio de '+label,async t=>{
  const {api,state,client,f,reads}=await setup(t);
  const pending=api.resolveReceipt('o');
  mutate(client);
  await a.rejects(pending,{code:'SV_PURCHASE_SESSION'});
  a.equal(state.tokens,0);a.deepEqual(reads,[]);a.equal(f.sdkWrites.length,0);
 });
}
test('un intento pendiente vuelve a verificar identidad aunque antes no hubiera ninguno',async t=>{
 const {api,state,client,f,reads}=await setup(t);
 a.equal((await api.resolveReceipt('o')).status,'none');
 const key='sv:purchase:commercial:v2:'+encodeURIComponent('https://purchase-fixture.invalid')+':u';
 const raw=JSON.stringify({kind:'receipt',phase:'committing',operationId:'order_operation',input:{orderKey:'o'}});
 client.sessionStorage.setItem(key,raw);
 state.onToken=()=>{client.currentRole='otro'};
 await a.rejects(api.resolveReceipt('o'),{code:'SV_PURCHASE_SESSION'});
 a.equal(state.tokens,1);a.deepEqual(reads,[]);a.equal(f.sdkWrites.length,0);
 a.equal(client.sessionStorage.getItem(key),raw);
});
test('un intento anterior sin base acreditada queda retenido antes de pedir identidad remota',async t=>{
 const {api,state,client,f,reads}=await setup(t);
 const key='sv:purchase:commercial:u';
 client.sessionStorage.setItem(key,'{}');
 await a.rejects(api.resolveReceipt('o'),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});
 a.equal(client.sessionStorage.getItem(key),'{}');
 a.equal(state.tokens,0);a.deepEqual(reads,[]);a.equal(f.sdkWrites.length,0);
});
test('no comunica ausencia si otra orden queda pendiente justo antes de devolver la consulta',async t=>{
 const {api,state,client,f,reads}=await setup(t);
 const key='sv:purchase:commercial:v2:'+encodeURIComponent('https://purchase-fixture.invalid')+':u';
 const raw=JSON.stringify({kind:'receipt',phase:'committing',operationId:'other_operation',input:{orderKey:'other'}});
 const result=api.resolveReceipt('o');
 queueMicrotask(()=>client.sessionStorage.setItem(key,raw));
 await a.rejects(result,{code:'SV_PURCHASE_UNRESOLVED'});
 a.equal(client.sessionStorage.getItem(key),raw);
 a.equal(state.tokens,0);a.deepEqual(reads,[]);a.equal(f.sdkWrites.length,0);
});
