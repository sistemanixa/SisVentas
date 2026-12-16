'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
const Origin=require('../cotizador/purchase-receipt-identity-v4');
const Session=require('../js/core/v4/receipt-annul-session');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const databaseURL='http://127.0.0.1:9000/?ns=demo-restart';
async function run(){
 const {t,intent,mode,cache,deny}=JSON.parse(fs.readFileSync(0,'utf8'));
 let writes=0,requests=0;
 const actor={uid:'actor'},now=()=>mode==='cut'?300:99000;
 const server=createLocalTrial({databaseURL,Adapter,Projection,Joint,allowAnnul:true,now,
  businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})},accessToken:async()=>'synthetic',
  fetchImpl:async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET')return Response.json(get(t,p));
   a.equal(mode,'cut');a.equal(o.method,'PUT');a.equal(p,'sv_labor_guard');
   set(t,p,JSON.parse(o.body));return new Response(null,{status:204});
  },
  conditionalTrial:decision=>{
   a.equal(mode,'cut');
   const changes=decision.apply(new Map(decision.paths.map(p=>[p,get(t,p)])),now());
   a.ok(changes);
   const next=structuredClone(t);
   for(const [p,v] of Object.entries(changes))set(next,p,v);
   // Terminate after applying the complete synthetic frame, before returning any ACK.
   fs.writeFileSync(1,JSON.stringify({t:next,cache,intent,writes:++writes,requests}));
   process.exit(72);
  }});
 const sendIntent=body=>{
  requests++;
  return server({method:'POST',headers:{authorization:'Bearer fixture'}},'/v4/purchase/receipt/annul',
   {databaseURL,cutId:'fixture-cut',intent:body});
 };
 const client=Session.create({databaseId:'demo_db',cutId:'fixture-cut',capture:()=>actor,current:x=>x===actor,
  storage:{getItem:k=>cache[k]??null,setItem:(k,v)=>cache[k]=v,removeItem:k=>delete cache[k]},
  operationId:()=>intent.operationId,now,readFresh:async p=>{if(p===deny)throw Error("Unavailable");return get(t,p);},sendIntent,
  digestText:async text=>crypto.createHash('sha256').update(text).digest('hex')});
 if(mode==='cut')return client.submit(intent);
 const result=mode==='resolve'?await client.resolve(intent.orderKey):await sendIntent(intent);
 fs.writeFileSync(1,JSON.stringify({result,t,writes,requests,cache}));
}
if(process.argv[2]==='--restart-synthetic')run().catch(e=>{console.error(e);process.exitCode=1;});
else {
 const test=require('node:test'),{spawnSync}=require('node:child_process');
 function child(mode,snapshot){
  const p=spawnSync(process.execPath,[__filename,'--restart-synthetic'],{encoding:'utf8',input:JSON.stringify({...snapshot,mode})});
  a.equal(p.status,mode==='cut'?72:0,p.stderr);
  return JSON.parse(p.stdout);
 }
 async function seed(){
  const {before:t,plan}=await require('./helpers/v4-oc-plan-measure.fixture.cjs').capture('annul');
  const orderKey=Object.keys(t.sisventas.ordenes)[0],path='sisventas/ordenes/'+orderKey;
  const {beforeHash:expectedHash,declaration}=plan.patch[path].anulacionRecepcion;
  const intent={operationId:plan.operationId,orderKey,expectedHash,declaration};
  const after=child('cut',{t,intent,cache:{}});
  a.equal(after.writes,1);a.equal(after.requests,1);a.equal(Object.keys(after.cache).length,1);
  for(const [p,value] of Object.entries(plan.patch))a.deepEqual(get(after.t,p),value,p);
  a.equal(Object.keys(after.t.sv_labor_receipts).length,1);
  return after;
 }
 test('fresh process resolves the pending cancellation without sending and replays without writing',async()=>{
  const after=await seed();
  const ui=child('resolve',after);
  a.equal(ui.requests,0);a.equal(ui.result.status,'committed');a.deepEqual(ui.cache,{});
  const server=child('replay',after);
  a.equal(server.result.body.status,'replay');a.equal(server.writes,0);a.deepEqual(server.t,after.t);
 });
 test('missing origin blocks server replay even after restart',async()=>{
  const after=await seed();
  set(after.t,Origin.path(after.intent.declaration.receiptIds[0]),null);
  pending(after);
  const server=child('replay',after);
  a.equal(server.result.status,409);a.equal(server.writes,0);a.deepEqual(server.t,after.t);
 });
 function pending(after){
  const ui=child('resolve',after);
  a.equal(ui.result.status,'unknown');a.equal(ui.requests,0);
  a.deepEqual(ui.cache,after.cache);a.deepEqual(ui.t,after.t);
 }
 test('inaccessible, incomplete or mismatched receipt proof never clears the pending record',async()=>{
  const after=await seed(),slot=Origin.path(after.intent.declaration.receiptIds[0]);
  pending({...after,deny:slot});
  for(const [k,v] of Object.entries({orderKey:'other',operationId:'other',actorUid:'other',stamp:1,eventHash:'a'.repeat(64),bindingHash:'b'.repeat(64),reversedBy:'other',schema:2,extra:1})){
   const changed=structuredClone(after);set(changed.t,slot+'/'+k,v);pending(changed);
  }
  const changed=structuredClone(after);
  changed.t.sisventas.ordenes[after.intent.orderKey].recepciones[0].items[0].costoUnitarioReal+=1;
  pending(changed);
 });
 test('missing inventory operation leaves pending state intact after restart',async()=>{
  const after=await seed();
  set(after.t,'sisventas/inventario_operativo/product/operaciones/'+after.intent.operationId,null);
  const ui=child('resolve',after);
  a.equal(ui.result.status,'unknown');a.equal(ui.requests,0);a.deepEqual(ui.cache,after.cache);
 });
}
if(process.argv[2]!=='--restart-synthetic')require('node:test')('two genuine receipts require both origin records after reload',async()=>{
 const {fixture}=require('./helpers/v4-oc-annul-ui.fixture.cjs');
 const x=await fixture({received:false,partialTrial:true}),{f,tree}=x;
 const port=Joint.client(x.sendReceipt).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 for(let i=0;i<2;i++){
  const order=tree.sisventas.ordenes.order;
  const h=await adapter.prepare({orderKey:'order',expectedRevision:order._svReadRevision,lines:[
   {index:0,quantity:1,unitCost:12,provider:'Proveedor',providerKey:'provider',expectedItem:structuredClone(order.items[0])}]});
  a.equal((await adapter.commit(h)).status,'committed');
 }
 const order=tree.sisventas.ordenes.order,receiptIds=order.recepciones.map(r=>r.id);
 const expectedHash=require('../cotizador/sale-financial-dependencies-model').sourceDigest(order);
 x.lostAck();
 await a.rejects(x.createSession().submit({orderKey:'order',expectedHash,declaration:{
  kind:'incorrect-entry',reason:'Carga equivocada',receiptIds,quantities:[{index:0,quantity:2}],
  custody:'none-affected',priorEffect:'not-reversed'}}),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 const slot=Origin.path(receiptIds[1]),record=get(tree,slot);
 a.equal(record.reversedBy,'ui-annul-1');
 const snapshot=Array.from(x.cache);
 set(tree,slot,null);
 a.equal((await x.createSession().resolve('order')).status,'unknown');
 a.deepEqual(Array.from(x.cache),snapshot);
 set(tree,slot,record);
 a.equal((await x.createSession().resolve('order')).status,'committed');
 a.equal(x.cache.size,0);a.equal(x.calls,1);a.equal(f.writes,3);
});
