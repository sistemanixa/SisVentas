'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./helpers/payment-two-actors-http.cjs');
test('payment operator fixture authenticates two real gateway identities and serves actual Account UI without business writes',async()=>{
 const f=await create();try{
  for(const [key,actor]of Object.entries(f.identities)){
   const verified=await f.authorize({method:'POST',url:'/cobranzas/operacion',headers:{authorization:'Bearer '+actor.token}});assert.equal(verified.uid,actor.uid);
   const html=await(await fetch(f.url+'/?actor='+key)).text();assert(html.includes('id="page-cuentacorriente"'));assert(html.includes('/fixture.js?actor='+key));
   const setup=await(await fetch(f.url+'/fixture.js?actor='+key)).text();assert(setup.includes(JSON.stringify(actor.uid)));assert(setup.includes('window["confirmarPagoCuentaCorriente"]='));
   const accountId=Object.keys(f.backend.get('sv_client_accounts/v1/records/all'))[0];
   const statement=await fetch(f.url+'/cuentas/extracto?accountId='+accountId,{headers:{Authorization:'Bearer '+actor.token}});assert.equal(statement.status,200,await statement.text());
  }
  await assert.rejects(f.authorize({method:'POST',url:'/',headers:{authorization:'Bearer invalid-synthetic'}}));
  f.backend.state.sv_access_resets={payment_b:{required:true,version:2}};
  await assert.rejects(f.authorize({method:'POST',url:'/',headers:{authorization:'Bearer '+f.identities.b.token}}),/contraseña|sesión|ingresar/i);
  assert.equal(f.backend.commits.length,0);assert.deepEqual(f.events,[]);
 }finally{await f.close();}
});
