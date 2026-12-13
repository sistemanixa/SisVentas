'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {createLocalTrial}=require('../cotizador/oc-standalone-lease-v4');
const M=require('../js/core/operational-read-model'),W=require('../js/core/operational-writes');
const {fixture,get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Projection=require('../js/core/purchase-order-sale-projection.v1');
const Joint=require('../js/core/v4/receipt-joint');
const {predicate}=require('../scripts/lib/v4-stock-revision-rules.cjs');
const sku='sisventas/inventario_operativo/product',mirror=M.index+'/inventario_operativo/product';
const checks=[0,1].map(i=>new vm.Script(predicate(i)));
function snapshot(tree,p){
 const val=()=>get(tree,p);
 return {val,exists:()=>val()!=null,isNumber:()=>typeof val()==='number',isString:()=>typeof val()==='string',
  child:k=>snapshot(tree,p+'/'+k),parent:()=>snapshot(tree,p.slice(0,p.lastIndexOf('/')))};
}
function stage(t,patch){
 const next=structuredClone(t);
 for(const [p,v] of Object.entries(patch))set(next,p,v);
 return next;
}
async function setup(){
 const f=await fixture();
 let t=(await capture('standalone')).before;
 const original={...get(t,sku),general:1};
 set(t,sku,original);set(t,mirror,M.summary('inventario_operativo',original));
 const events=[],attempts=[],readFresh=async p=>get(t,p),barriers={};
 const hook=async k=>{const fn=barriers[k];delete barriers[k];if(fn)await fn();};
 function store(kind,patch){
  const next=stage(t,patch);
  const allowed=[sku,mirror].map((p,i)=>checks[i].runInNewContext({data:snapshot(t,p),newData:snapshot(next,p),$record:'product'}));
  attempts.push({kind,allowed});
  if(!allowed.every(Boolean))throw Error('stale stock revision');
  t=next;events.push(kind);
 }
 const databaseURL='http://127.0.0.1:9000/?ns=demo-count';
 const responses=[],decisions=[];
 const server=createLocalTrial({databaseURL,Adapter,Projection,Joint,now:f.options.now,
  businessAuth:{verifyIdToken:async()=>({uid:'actor',svAccessVersion:8})},accessToken:async()=>'synthetic',
  fetchImpl:async(u,o)=>{
   const p=decodeURIComponent(u.pathname.slice(1,-5));
   if(o.method==='GET')return Response.json(get(t,p));
   if(o.method==='PUT')set(t,p,JSON.parse(o.body));
   else if(o.method==='DELETE')delete t.sv_labor_guard;
   else throw Error('Unexpected fallback');
   return new Response(null,{status:204});
  },
  conditionalTrial:async gate=>{
   await hook('receipt');
   const current=new Map(gate.paths.map(p=>[p,get(t,p)]));
   const writes=gate.apply(current,f.options.now());
   decisions.push({held:current.has('sv_labor_guard'),stock:current.has(sku)&&current.has(mirror),accepted:!!writes});
   if(!writes)throw Error('Changed at apply');
   store('receipt',writes);
  }});
 const port=Joint.client(async intent=>{
  const r=await server({method:'POST',headers:{authorization:'Bearer synthetic'}},'/v4/purchase/receipt/confirm',
   {databaseURL,cutId:'fixture-cut',intent});
  responses.push(r.status);
  if(r.status!==200)throw Error('No confirmation');
  return {committed:true,operationId:r.body.operationId};
 }).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const client=Adapter.create({...f.options,...port,readFresh,projectSale:Projection.create()});
 const app={options:{databaseURL:'https://demo.invalid'}},user={uid:'counter'};
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:user},currentRole:'admin',currentUserUid:user.uid,isAuthenticated:true,
  document:{addEventListener(){},removeEventListener(){}},svCapturarContextoOperacion:()=>()=>user===root.fbAuth.currentUser,
  PERMISOS_ROLES:{admin:{indiceRevision:1}},permisoModulo:m=>['ordenes','productos'].includes(m),
  SVGuardedWrites:require('../js/core/guarded-writes'),SVV4Session:require('../js/core/v4/session'),
  SVInventoryCountModel:require('../js/core/inventory-count-model.v1')};
 const count=W.create(root,M);
 count.install({sdk:{ref:(_,p)=>p||'',get:async p=>{const v=get(t,p);return {val:()=>v};},update:async(_,patch)=>{
  a.equal(Object.keys(patch).length,10);await hook('count');store('count',patch);
 }}});
 const command=(id='count1',quantity=0)=>{
  const r=get(t,sku);
  return {uid:user.uid,id,count:quantity,ts:100,reason:'Conteo físico',user:'Oficina',expectedGeneral:r.general,
   expectedRevision:r.stockFlowRevision,expectedReadRevision:r._svReadRevision,expectedReadOperation:r._svReadOperation};
 };
 return {get tree(){return t;},events,attempts,barriers,command,count:(cmd=command())=>count.recount('product',cmd),
  receive:async()=>client.commit(await client.prepare(f.request)),responses,decisions,get receipts(){return Object.keys(t.sv_labor_receipts||{}).length;}};
}
function verify(f,g,physical,read,pending){
 const row=get(f.tree,sku);
 a.deepEqual([row.general,row.stockFlowRevision,row._svReadRevision,row.enCompra],[g,physical,read,pending]);
 a.deepEqual(get(f.tree,mirror),M.summary('inventario_operativo',row));
}
test('count clears last unit while receipt is waiting at commit',async()=>{
 const f=await setup();let saved;
 f.barriers.receipt=async()=>{await f.count();saved=structuredClone(f.tree);delete saved.sv_labor_guard;};
 await a.rejects(f.receive(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.deepEqual(f.responses,[503]);a.deepEqual(f.decisions,[{held:true,stock:true,accepted:false}]);
 a.deepEqual(f.tree,saved);a.deepEqual(f.events,['count']);a.equal(f.receipts,0);
 verify(f,0,2,8,2);
 a.equal(get(f.tree,sku).ajustesConteo.count1.cantidadContada,0);
 await a.rejects(f.receive());a.equal(f.responses.length,1);
});
test('receipt lands after both count reads, before ten leaf writes',async()=>{
 const f=await setup();let saved;
 f.barriers.count=async()=>{await f.receive();saved=structuredClone(f.tree);};
 await a.rejects(f.count(),{code:'SV_OPERATIONAL_CONFLICT'});
 a.deepEqual(f.tree,saved);a.deepEqual(f.events,['receipt']);
 a.deepEqual(f.attempts.at(-1),{kind:'count',allowed:[false,false]});
 verify(f,2,2,8,1);
 await f.count(f.command('fresh',1));verify(f,1,3,9,1);
 a.equal(f.receipts,1);a.equal(get(f.tree,sku).ajustesConteo.fresh.cantidadAnterior,2);
});
test('an old observation of one is invalid after 1 to 0 to 1',async()=>{
 const f=await setup(),old=f.command('old');
 await f.count();await f.receive();verify(f,1,3,9,1);
 const after=structuredClone(f.tree);
 await a.rejects(f.count(old),/stock cambió/);
 a.deepEqual(f.tree,after);a.equal(f.attempts.length,2);
});
test('unchanged count creates no synthetic revision',async()=>{
 const f=await setup();await a.rejects(f.count(f.command('same',1)),/diferencia/);
 a.equal(f.attempts.length,0);verify(f,1,1,7,2);
});
test('count replay after receipt returns the latest balance without another write',async()=>{
 const f=await setup(),cmd=f.command();
 await f.count(cmd);await f.receive();
 const after=structuredClone(f.tree);
 const replay=await f.count(cmd);
 a.equal(replay.value.general,1);
 a.equal(replay.value.stockFlowRevision,3);
 a.deepEqual(f.tree,after);a.deepEqual(f.events,['count','receipt']);
});
test('a delayed count whose target now equals stock cannot take credit for a receipt',async()=>{
 const f=await setup(),cmd=f.command('sameTarget',2);
 f.barriers.count=async()=>{await f.receive();};
 await a.rejects(f.count(cmd),{code:'SV_OPERATIONAL_CONFLICT'});
 a.deepEqual(f.attempts.at(-1),{kind:'count',allowed:[false,false]});
 a.deepEqual(f.events,['receipt']);verify(f,2,2,8,1);
 a.equal(get(f.tree,sku+'/ajustesConteo/sameTarget'),null);
});
test('receipt also rejects a restored balance with newer revisions',async()=>{
 const f=await setup();
 f.barriers.receipt=async()=>{
  await f.count();await f.count(f.command('count2',1));
 };
 await a.rejects(f.receive(),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 a.deepEqual(f.decisions,[{held:true,stock:true,accepted:false}]);
 a.deepEqual(f.events,['count','count']);
 verify(f,1,3,9,2);a.equal(f.receipts,0);
});
