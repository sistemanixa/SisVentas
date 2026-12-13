'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1'),Joint=require('../js/core/v4/receipt-joint');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
const databaseURL='http://127.0.0.1:9000/?ns=demo-annul';
async function setup(mode){
 const {before:t,plan}=await capture('annul');
 if(mode==='wire'){const {wire}=require('./helpers/v4-oc-lease-local.cjs');Object.assign(t,wire(t));}
 const orderKey=Object.keys(t.sisventas.ordenes)[0],path='sisventas/ordenes/'+orderKey;
 const {declaration,beforeHash:expectedHash}=plan.patch[path].anulacionRecepcion;
 const intent={orderKey,operationId:plan.operationId,expectedHash,declaration};
 let clock=299;
 const patches=[];
 const fetchImpl=async(u,o)=>{
  const p=decodeURIComponent(u.pathname.slice(1,-5));
  if(o.method==='GET')return Response.json(get(t,p));
  if(o.method==='PUT'){
   t.sv_labor_guard=JSON.parse(o.body);
   if(mode==='preexisting')set(t,'sv_labor_receipts/'+t.sv_labor_guard.opId,{fence:'earlier'});
   if(mode==='drift')t.sisventas.inventario_operativo.product.general++;
  }
  if(o.method==='DELETE')delete t.sv_labor_guard;
  if(o.method==='PATCH'){
   const v=JSON.parse(o.body),g=t.sv_labor_guard;
   if(g.expiresAt<=clock||v.sv_labor_guard!==null||v['sv_labor_receipts/'+g.opId]?.fence!==g.fence)return new Response(null,{status:403});
   patches.push(v);
   for(const [k,value] of Object.entries(v))set(t,k,value);
   if(mode==='old')t.sv_labor_receipts[g.opId].fence='prior';
   if(['old','lost'].includes(mode))throw Error('ACK');
  }
  return new Response(null,{status:204});
 };
 const conditionalTrial=mode?.startsWith('joint')?async decision=>{
  const current=new Map(decision.paths.map(path=>[path,get(t,path)??null]));
  if(mode==='joint-stale')current.set(path,null);
  const writes=decision.apply(current,mode==='joint-expiry'?t.sv_labor_guard.expiresAt:++clock);
  if(!writes)throw Object.assign(Error('conflict'),{code:'SV_OC_RECEIPT_CONFLICT'});
  patches.push(writes);
  for(const [k,value] of Object.entries(writes))set(t,k,value);
  if(mode==='joint-lost')throw Error('lost response');
 }:undefined;
 const server=createLocalTrial({conditionalTrial,allowAnnul:mode!=='off',databaseURL,Adapter,Projection,Joint,now:()=>++clock,fetchImpl,accessToken:async()=>'synthetic',
 businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})}});
 const send=()=>server({method:'POST',headers:{authorization:'Bearer fixture'}},'/v4/purchase/receipt/annul',
  {databaseURL,cutId:t.sisventas.config.stockFlow.cutId,intent});
 return {t,patches,send,plan,terminal:()=>t.sisventas.ordenes[orderKey].anulacionRecepcion};
}
for(const mode of ['normal','wire','off','lost','old','drift'])test('annul '+mode,async()=>{
 const f=await setup(mode),res=await f.send();
 assert.equal(res.status,({off:404,drift:409,old:503})[mode]??200);
 if(['drift','off'].includes(mode))return assert.equal(f.patches.length,0);
 for(const [p,v] of Object.entries(f.plan.patch))assert.deepEqual(f.patches[0][p],v);
 assert.equal((await f.send()).body.status,'replay');
 assert.equal(f.patches.length,1);
});
for(const field of ['cutId','evidenceOrigin','products','stamp','actor'])test('reject stale '+field,async()=>{
 const f=await setup();
 assert.equal((await f.send()).status,200);
 if(field==='cutId')f.t.sisventas.config.stockFlow.cutId='next';
 else f.terminal()[field]=field==='products'?['product','product']:'other';
 assert.equal((await f.send()).status,409);
 assert.equal(f.patches.length,1);
});
test('earlier technical receipt blocks new write',async()=>{
 const f=await setup('preexisting');
 assert.equal((await f.send()).status,503);
 assert.equal(f.patches.length,0);
 assert.equal(f.terminal(),undefined);
});

for(const mode of ['joint','joint-lost','joint-expiry','joint-stale'])test('conditional cancellation '+mode,async()=>{
 const f=await setup(mode),r=await f.send();
 if(['joint-expiry','joint-stale'].includes(mode)){
  assert.notEqual(r.status,200);assert.equal(f.patches.length,0);assert.equal(f.terminal(),undefined);return;
 }
 assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(f.patches.length,1);
 for(const [p,v] of Object.entries(f.plan.patch))assert.deepEqual(f.patches[0][p],v);
 assert.equal((await f.send()).body.status,'replay');assert.equal(f.patches.length,1);
});
