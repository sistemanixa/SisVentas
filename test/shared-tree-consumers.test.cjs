'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {create,createObserver,verifyStep}=require('./helpers/shared-tree-consumers.cjs');
const {run}=require('./helpers/f8-one-tree.cjs');
const {setup,final}=require('./helpers/client-shared-tree.cjs');
const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
const {createLab}=require('./helpers/shared-rtdb-lab.cjs');

async function checkReadFailures(data){
 const bytes=JSON.stringify(data);
 const first={purpose:'initial',revision:1,data};
 await assert.rejects(verifyStep({read:async()=>({revision:2,data})},'initial',first),/revisión cambió/);
 // Fallas de vista de lectura, sin sembrar ni restaurar otra imagen.
 for(const [path,override] of [
  ['sisventas/inventario_operativo/p0',()=>null],
  ['sisventas/compras_resumen/inventario_operativo/p0',r=>({...r,general:r.general+1})],
  ['sv_client_accounts_config',r=>({...r,ready:false})],
  ['sv_commercial_pages_config',r=>({...r,ready:false})],
  ['sv_client_history_config',r=>({...r,ready:false})],
  ['sisventas/ventas/s',r=>({...r,totalPagado:0})]
 ]){
  let reached=false;
  const reader=create({read:async key=>{
   const value=structuredClone(key.split('/').reduce((o,k)=>o?.[k],data)??null);
   if(key!==path)return value;
   reached=true;
   return override(value);
  }});
  await assert.rejects(reader.inspect(),path);
  assert.ok(reached,path);
 }
 assert.equal(JSON.stringify(data),bytes);
}

// Transporte HTTP en memoria. Una sola imagen con control de revisión, sin sockets.
test('F8 | Stock, venta, saldo e historial tras seis operaciones y recargas sobre la misma base',async t=>{
 const namespace='demo-joint-00000000-0000',host='127.0.0.1:15555';
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:host,SV_JOINT_EXCLUSIVE:namespace})){
  const prior=process.env[k];
  t.after(()=>{if(prior===undefined)delete process.env[k];else process.env[k]=prior});
  process.env[k]=v;
 }
 let body='null',writes=0,consumer;
 async function request(url,init){
  assert.equal(url,'http://'+host+'/shared.json?ns='+namespace);
  if(init.method==='PUT'){
   assert.equal(init.headers['If-Match'],JSON.stringify(String(writes)));
   body=init.body;
   writes++;
  }else assert.equal(init.method??'GET','GET');
  return new Response(body,{headers:{ETag:JSON.stringify(String(writes))}});
 }
 function open({current,publicKeys}){
  assert.equal(consumer,undefined);
  const lab=createLab({current,publicKeys,request});
  consumer=createObserver(lab,{includeInitial:true});
  return {...lab,async seed(initial){
   assert.equal(writes,0);
   const saved=await lab.seed(initial);
   const snapshot=await lab.read();
   await consumer.observe({purpose:'initial',...snapshot});
   await checkReadFailures(snapshot.data);
   return saved;
  }};
 }
 await run(t,{open,setup,oc,final,observe:event=>consumer.observe(event)});
 const rows=consumer.finish();
 assert.equal(writes,7);
 assert.deepEqual(rows.map(r=>r.revision),[1,2,3,4,5,6,7]);
 t.diagnostic(JSON.stringify(rows.map(({purpose,view:v})=>[purpose,v.general,v.enCompra,v.cost,v.cents])));
});
