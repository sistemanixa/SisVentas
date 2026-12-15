'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const {create}=require('./helpers/payment-two-actors-http.cjs');
async function boot(f,actor){
 const text=await(await fetch(f.url+'/fixture.js?actor='+actor)).text(),marker='// Synthetic actor setup; no product action overrides.';
 assert(text.includes(marker));const box={window:{fbAuth:{},SVServiceAuth:{}},crypto:crypto.webcrypto};
 vm.runInNewContext(text.slice(text.indexOf(marker)),box);return box.window;
}
test('actual synthetic push setup creates distinct keys across actor, reload and every push',async()=>{
 const f=await create();try{
  const keys=[];for(const actor of ['a','a','b','b']){
   const window=await boot(f,actor);assert.equal(window.currentUserUid,f.identities[actor].uid);
   assert.equal(await window.fbAuth.currentUser.getIdToken(),f.identities[actor].token);
   for(let i=0;i<25;i++)keys.push(window.fbPush().key);
  }
  assert.equal(new Set(keys).size,100);for(const key of keys)assert.match(key,/^[A-Za-z0-9_-]+$/);
  assert.equal(f.backend.commits.length,0);
 }finally{await f.close();}
});
test('two-actor HTTP fixture preserves canonical payment reads and resolves actual last-cent race after a reload',async()=>{
 const f=await create();try{
  const a=await boot(f,'a'),reloadedA=await boot(f,'a'),b=await boot(f,'b');
  function command(window,amount){return{id:'payment-intent-'+crypto.randomUUID(),kind:'registrar',opciones:{grupoPago:window.fbPush().key,montoTotal:amount,solicitudes:[{ventaFbKey:'s120',pagoKey:window.fbPush().key,monto:amount,pago:{fecha:'2026-11-03',usuario:'Cobrador ficticio',ts:1793664000000}}]}};}
  async function send(actor,body){const response=await fetch(f.url+'/cobranzas/operacion',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+f.identities[actor].token},body:JSON.stringify(body)});return{status:response.status,value:await response.json()};}
  const partial=command(a,99.99);assert.equal((await send('a',partial)).status,200);
  const path='sisventas/pagos/'+partial.opciones.solicitudes[0].pagoKey;
  for(const uid of ['u','payment_b'])assert.deepEqual(await f.backend.store.readAsUser(path,{uid,claims:{uid}}),f.backend.get(path));
  await assert.rejects(f.backend.store.readAsUser(path,{uid:'unknown',claims:{uid:'unknown'}}),e=>e.statusCode===403);
  await assert.rejects(f.backend.store.readAsUser('sisventas',{uid:'payment_b',claims:{uid:'payment_b'}}),e=>e.statusCode===403);
  const requests=[command(reloadedA,0.01),command(b,0.01)];f.armRace();
  const results=await Promise.all([send('a',requests[0]),send('b',requests[1])]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify({results,events:f.events,sale:f.backend.get('sisventas/ventas/s120'),payments:Object.values(f.backend.get('sisventas/pagos')).filter(p=>p.ventaFbKey==='s120')}));
  const winner=results.findIndex(r=>r.status===200),loser=1-winner;assert.equal(results[loser].value.code,'SV_PAYMENT_BALANCE_CHANGED');
  const payments=Object.values(f.backend.get('sisventas/pagos')).filter(p=>p.ventaFbKey==='s120');assert.equal(payments.length,2);assert.equal(payments.reduce((n,p)=>n+Math.round(p.monto*100),0),10000);
  assert.equal(f.backend.commits.length,2);assert.equal(f.backend.get('sisventas/ventas/s120/totalPagado'),100);
  assert.equal(f.backend.get('sv_labor_receipts/'+requests[winner].id).actorUid,['u','payment_b'][winner]);assert.equal(f.backend.get('sv_labor_receipts/'+requests[loser].id),null);
  f.backend.state.sv_chat_roles.payment_b.activo=false;
  await assert.rejects(f.backend.store.readAsUser(path,{uid:'payment_b',claims:{uid:'payment_b'}}),e=>e.statusCode===403);
 }finally{await f.close();}
});
