'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {fixture,get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
const databaseURL='http://127.0.0.1:9000/?ns=demo-test';
async function setup(mode){
 let multiRequest;
 const configure=mode?.startsWith('multi')?async src=>{
  const op=require('../js/core/operational-read-model'),db=src.tree.sisventas;
  const order=db.ordenes[src.orderKey],second={...order.items[0],productoKey:'second',codigo:'P2'};
  const stock={...db.inventario_operativo.product,general:4};
  assert.equal(second.productoKey,'second');
  order.items.push(second);order.total=order.items.reduce((s,i)=>s+i.subtotal,0);
  db.inventario_operativo.second=stock;
  db.compras_resumen.inventario_operativo.second=op.summary('inventario_operativo',stock);
  db.compras_resumen.ordenes[src.orderKey]=op.summary('ordenes',order);
  multiRequest=structuredClone(src.request);
  multiRequest.lines.push({...multiRequest.lines[0],index:1,expectedItem:structuredClone(second)});
 }:undefined;
 const {before:t,plan}=await capture(mode?.startsWith('linked')?'linked':'standalone',configure),f=await fixture();
 if(multiRequest){f.request=multiRequest;f.options.readFresh=async p=>get(t,p);}
 if(mode?.startsWith('linked')){
  const src=await require('./purchase-order-sale-projection.test.cjs').fixture();
  f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};
  f.options.readFresh=async p=>get(t,p);
 }
 let body,clock=200,held=false;
 const events=[],commits=[];
 const port=Joint.client(async intent=>{
  body={databaseURL,cutId:'fixture-cut',intent};
  return {committed:true,operationId:intent.operationId};
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const client=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 await client.commit(await client.prepare(f.request));
 const fetchImpl=async(url,o)=>{
  const u=new URL(url),p=decodeURIComponent(u.pathname.slice(1,-5)),v=o.body&&JSON.parse(o.body);
  events.push([o.method,p]);
  const ok=()=>new Response(null,{status:204}),deny=()=>new Response(null,{status:403});
  if(o.method==='GET')return Response.json(get(t,p));
  const auth=JSON.parse(u.searchParams.get('auth_variable_override'));
  const {token}=auth;
  if(auth.uid!=='sv-labor-service'||!token.svLaborService)return deny();
  if(o.method==='PUT'){
   if(token.mode!=='acquire'||v.expiresAt!==clock+5000||v.fence!==token.fence)return deny();
   if(mode==='busy'||held)return deny();
   held=true;t.sv_labor_guard=v;
   if(mode==='multi-change')t.sisventas.inventario_operativo.second.general++;
   if(mode==='origin-race')set(t,'sv_purchase_receipt_origins/v1/'+plan.operationId,{orderKey:'other'});
   if(mode==='change')t.sisventas.ordenes[f.orderKey].extra=1;
   if(mode==='linked-change')t.sisventas.pagos.pay.extra=1;
   if(mode==='reset')t.sv_access_resets.actor.version++;
   if(mode==='timeout')clock+=4100;
   return ok();
  }
  if(['fence','opId','actorUid','digest'].some(k=>token[k]!==t.sv_labor_guard?.[k]))return deny();
  if(o.method==='DELETE'&&token.mode==='abort'){held=false;delete t.sv_labor_guard;return ok();}
  if(o.method==='PATCH'&&token.mode==='commit'){
   const g=t.sv_labor_guard,r=v['sv_labor_receipts/'+g.opId];
   if(mode==='late')clock+=5100;
   if(!held||clock>=g.expiresAt||r?.fence!==g.fence||r.digest!==g.digest||v.sv_labor_guard!==null)return deny();
   for(const [path,x] of Object.entries(v))set(t,path,x);
   held=false;commits.push(v);
   if(mode==='lost')throw Error('ACK');
   return ok();
  }
  throw Error('method');
 };
 const serve=createLocalTrial({databaseURL,Adapter,Projection,Joint,now:()=>clock,fetchImpl,accessToken:async()=>'synthetic',
  businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})}});
 const send=(action='confirm')=>serve({method:'POST',headers:{authorization:'Bearer fixture'}},'/v4/purchase/receipt/'+action,body);
 return {events,commits,send,t,plan,order:t.sisventas.ordenes[f.orderKey]};
}
test('standalone',async()=>{
 const f=await setup(),res=await f.send();
 assert.equal(res.status,200,JSON.stringify(f.events));
 assert.equal(f.commits.length,1);
});
test('exact scope, full reread under lease, replay',async()=>{
 const f=await setup();
 assert.equal((await f.send()).status,200);
 const i=f.events.findIndex(([m])=>m==='PUT');
 assert.deepEqual(f.events[i],['PUT','sv_labor_guard']);
 assert.deepEqual(f.events.slice(i+1,-1).map(([m,p])=>m==='GET'&&p).sort(),[...Object.keys(f.plan.preconditions),Object.keys(f.commits[0]).find(p=>p.startsWith('sv_labor_receipts/'))].sort());
 assert.deepEqual(f.events.at(-1),['PATCH','']);
 const patch=f.commits[0];
 assert.equal(Object.keys(patch).length,9);
 assertOrigin(f);
 for(const [p,v] of Object.entries(f.plan.patch))assert.deepEqual(patch[p],v);
 assert.ok(Object.keys(patch).some(p=>/^sv_labor_receipts\/oc4_[a-f0-9]{64}$/.test(p)));
 await f.send();assert.equal(f.commits.length,1);
 assert.ok(!f.events.some(([m,p])=>m==='GET'&&!p));
});
for(const mode of ['change','reset','timeout','busy','late','lost'])test(mode,async()=>{
 const f=await setup(mode),res=await f.send();
 assert.equal(res.status,mode==='lost'?200:['busy','late'].includes(mode)?503:409);
 assert.equal(f.commits.length,Number(mode==='lost'));
 assert.equal(f.events.filter(([m])=>m==='PATCH').length,Number(['late','lost'].includes(mode)));
 if(mode==='lost')assert.match(f.events.at(-1)[1],/^sv_labor_receipts\//);
 if(['timeout','reset','change'].includes(mode))assert.deepEqual(f.events.at(-1),['DELETE','sv_labor_guard']);
});
test('inconsistent link and annul excluded',async()=>{
 const f=await setup();f.order.ventaFbKey='sale';
 assert.equal((await f.send('annul')).status,404);
 assert.equal((await f.send()).status,409);
 assert.ok(f.events.every(([m])=>m==='GET'));
});
test('local only',()=>assert.throws(()=>createLocalTrial({databaseURL:'https://invalid.example/'}),/local/));
test('linked sale, all derived outputs and full payment recheck',async()=>{
 const f=await setup('linked');
 assert.equal((await f.send()).status,200);
 assert.equal(f.commits.length,1);
 assert.equal(Object.keys(f.commits[0]).length,56);
 assertOrigin(f);
 for(const [p,v] of Object.entries(f.plan.patch))assert.deepEqual(f.commits[0][p],v);
 const held=f.events.slice(f.events.findIndex(([m])=>m==='PUT')+1,-1);
 assert.equal(Object.keys(f.plan.preconditions).length,41);
 const required=new Set([...Object.keys(f.plan.preconditions),...Object.keys(f.commits[0]),
  'sv_client_history_config','sv_client_history/v1/state','sv_client_history/v1',
  'sv_sale_financial_dependencies/v1/coverage','sv_sale_financial_dependencies/v1']);
 required.delete('sv_labor_guard');
 assert.equal(required.size,82);
 assert.deepEqual(held.map(([m,p])=>m==='GET'&&p).sort(),[...required].sort());
 const drift=await setup('linked-change');
 assert.equal((await drift.send()).status,409);
 assert.ok(drift.events.some(([m])=>m==='PUT'));
 assert.equal(drift.commits.length,0);
});
for(const kind of ['standalone','linked'])test('local runner '+kind,async()=>{
 let t;
 const {run,wire}=require('./helpers/v4-oc-lease-local.cjs');
 await run({kind,databaseURL,seed:async value=>{t=value;},read:async p=>get(t,p),accessToken:async()=>'synthetic',
  fetchImpl:async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET')return Response.json(get(t,p));
   if(o.method==='PUT')set(t,p,JSON.parse(o.body));
   if(o.method==='PATCH')for(const [path,value]of Object.entries(JSON.parse(o.body)))set(t,path,wire(value));
   return new Response(null,{status:204});
  }});
});

for(const mode of ['multi','multi-change'])test('recepción de dos productos '+mode,async()=>{
 const f=await setup(mode),db=f.t.sisventas,changed=mode==='multi-change';
 const res=await f.send();
 assert.equal(res.status,changed?409:200);
 assert.equal(f.commits.length,changed?0:1);
 assert.equal(db.inventario_operativo.product.general,changed?10:11);
 assert.equal(db.inventario_operativo.second.general,5);
 assert.equal(db.inventario_operativo.second.stockFlowRevision,changed?1:2);
 assert.equal(db.compras_resumen.inventario_operativo.second.general,changed?4:5);
});

function assertOrigin(f){
 const id=f.plan.operationId,slot='sv_purchase_receipt_origins/v1/'+id;
 assert.equal(f.plan.preconditions[slot],null);
 assert.deepEqual(Object.keys(f.commits[0]).filter(p=>p.startsWith('sv_purchase_receipt_origins/')),[slot]);
 assert.equal(f.commits[0][slot].operationId,id);
 assert.equal(f.commits[0][slot].actorUid,'actor');
 assert.deepEqual(f.events.filter(([m,p])=>m==='GET'&&p===slot).slice(-1),[['GET',slot]]);
}
test('origin becomes occupied after planning, no receipt is written',async()=>{
 const f=await setup('origin-race');
 assert.equal((await f.send()).status,409);
 assert.equal(f.commits.length,0);
 assert.deepEqual(get(f.t,'sv_purchase_receipt_origins/v1/'+f.plan.operationId),{orderKey:'other'});
});
for(const kind of ['standalone','annul'])test('consumer exact origin slots, 64 inclusive '+kind,async()=>{
 const {originSlots}=require('../cotizador/purchase-receipt-internal-consumer-v4');
 const {plan}=await capture(kind),old=plan.preconditions;
 const order=Object.keys(plan.patch).find(p=>p.startsWith('sisventas/ordenes/')).split('/')[2];
 const slot=Object.keys(old).find(p=>p.startsWith('sv_purchase_receipt_origins/'));
 const check=x=>originSlots(x,order,'actor',kind==='annul');
 // Synthetic padding exercises the count only, never sent to a driver.
 while(Object.keys(old).length<64)old['test/'+Object.keys(old).length]=null;
 assert.deepEqual(check(plan),[slot]);
 for(const mutate of [
  x=>{x.preconditions['test/overflow']=null},
  x=>{delete x.preconditions[slot]},
  x=>{delete x.patch[slot]},
  x=>{x.patch[slot+'/extra']=false},
  x=>{x.patch[slot].reversedBy='foreign'},
  x=>{x.preconditions[slot]={orderKey:'other'}}
 ]){
  const x=structuredClone(plan);mutate(x);assert.throws(()=>check(x));
 }
});
