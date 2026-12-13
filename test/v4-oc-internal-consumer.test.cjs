'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const root=path.join(__dirname,'..');
const requireProduct=Module.createRequire(path.join(root,'package.json'));
const Consumer=require('../cotizador/purchase-receipt-internal-consumer-v4');
const Adapter=requireProduct('./js/core/purchase-order-receipt-adapter.v1'),Projection=requireProduct('./js/core/purchase-order-sale-projection.v1'),Binding=requireProduct('./js/core/v4/receipt-joint');
async function setup({lose=false,race=false,kind='standalone'}={}){
 const {before,plan:expectedPlan}=await requireProduct('./test/helpers/v4-oc-plan-measure.fixture.cjs').capture(kind);
 const f=await requireProduct('./test/helpers/purchase-order-receipt-persistence.fixture.cjs').fixture();
 for(const k of Object.keys(f.tree))delete f.tree[k];Object.assign(f.tree,structuredClone(before));
 if(kind==='linked'){const src=await requireProduct('./test/purchase-order-sale-projection.test.cjs').fixture();f.request={orderKey:src.orderKey,expectedRevision:src.order._svReadRevision||0,lines:src.lines};}
 const read=f.options.readFresh,receipts=new Map();let commits=0,resolves=0,last;
 const driver={async commit(r){commits++;last=structuredClone(r);
  // Fictional storage engine: check and apply in one synchronous critical step.
  // No yield between current snapshot comparison and applying every write.
  const get=p=>structuredClone(p.split('/').reduce((v,k)=>v?.[k],f.tree)??null);
  if(race)f.tree.sv_permisos.administrativo.indiceRevision++;
  for(const[p,old]of Object.entries(r.preconditions))if(!require('node:util').isDeepStrictEqual(get(p),old))throw Object.assign(Error('race'),{code:'SV_OC_RECEIPT_CONFLICT'});
  if(f.options.now()>=r.expiresAt)throw Object.assign(Error('expired'),{code:'SV_OC_RECEIPT_CONFLICT'});
  const next=structuredClone(f.tree);for(const[p,v]of Object.entries(r.patch)){const ks=p.split('/');let n=next;for(const k of ks.slice(0,-1))n=n[k]??={};if(v===null)delete n[ks.at(-1)];else n[ks.at(-1)]=structuredClone(v);}
  const result={committed:true,operationId:r.operationId,actorUid:r.actorUid,cutId:r.cutId,fingerprint:r.fingerprint};receipts.set(r.operationId,result);
  for(const k of Object.keys(f.tree))delete f.tree[k];Object.assign(f.tree,next);
  if(lose)throw Error('ACK lost');return result;
 },async resolve(q){resolves++;return receipts.get(q.operationId)??null;}};
 const options={Adapter,Projection,Joint:Binding,readFresh:read,now:f.options.now,authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}})};
 const consumer=Consumer.create({...options,conditionalDriver:driver});
 const port=Binding.client(async body=>{try{return await consumer.confirm(body);}catch(e){if(process.env.SV_OC_DIAG)for(let c=e;c;c=c.cause)console.log(c.stack);throw e;}}).create({current:()=>true,actor:f.options.capture(),cutId:'fixture-cut'});
 const adapter=Adapter.create({...f.options,...port,projectSale:Projection.create()});
 return{f,options,consumer,driver,read,expectedPlan,run:async()=>adapter.commit(await adapter.prepare(f.request)),stats:()=>({commits,resolves,last})};
}
for(const kind of ['standalone','linked'])test('Joint genuino '+kind+' conserva todos OLD/derivados en acto RAM único',async()=>{const x=await setup({kind}),r=await x.run();a.equal(r.status,'committed');const s=x.stats();a.equal(s.commits,1);a.equal(s.resolves,0);a.ok(Object.keys(s.last.preconditions).length>=11);a.ok(Object.keys(s.last.patch).length>=6);a.ok(Object.hasOwn(s.last.preconditions,'sv_access_resets/actor'));a.deepEqual(s.last.patch,x.expectedPlan.patch);a.deepEqual(s.last.preconditions,x.expectedPlan.preconditions);});
test('carrera de permiso sólo consulta se rechaza sin escribir orden',async()=>{const x=await setup({race:true}),before=await x.read('sisventas/ordenes/'+x.f.request.orderKey);await a.rejects(x.run);a.deepEqual(await x.read('sisventas/ordenes/'+x.f.request.orderKey),before);a.equal(x.stats().commits,1);});
test('ACK perdido consulta recibo exacto sin segundo envío',async()=>{const x=await setup({lose:true});a.equal((await x.run()).status,'committed');a.equal(x.stats().commits,1);a.equal(x.stats().resolves,1);});
test('sin proveedor condicional permanece bloqueado antes de enviar',async()=>{const x=await setup(),c=Consumer.create(x.options);await a.rejects(()=>c.confirm({operationId:'op',orderKey:'order'}),{code:'SV_OC_RECEIPT_CONFLICT'});a.equal(x.stats().commits,0);});
