'use strict';
// Genuine local Session + receipt model + Graph/financial projectors. RAM CAS transport,
// not Firebase Rules or a deployed conditional writer certification.
const test=require('node:test'),assert=require('node:assert/strict');
const Session=require('../js/core/purchase-order-receipt-session.v1'),Project=require('../js/core/purchase-order-sale-projection.v1'),Projection=require('../js/core/operational-read-model'),Policy=require('../js/core/purchase-action-policy.v1');
const {fixture,put,get}=require('./purchase-order-sale-projection.test.cjs');
for(const target of ['order','sale','order-summary'])test('real receipt Session rejects '+target+' deletion after its final read with no partial confirmation',async()=>{
 const f=await fixture(),tree=structuredClone(f.state),cache=new Map(),db={app:{options:{databaseURL:'https://receipt-race.fixture.invalid'}}},actor={uid:'actor',role:'vendedor',epoch:1},permissions={vendedor:{indiceVersion:2,indiceRevision:1,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true}}}};
 put(tree,'sisventas/config/stockFlow',{schema:1,ready:true,cutId:'fixture-cut'});
 for(const change of f.changes){const domain=change.path.split('/')[1],id=change.path.split('/')[2];if(domain==='ventas')continue;const summary=Projection.summary(domain,change.before);if(domain==='inventario_operativo')summary.stockFlowRevision=change.before.stockFlowRevision;put(tree,'sisventas/compras_resumen/'+domain+'/'+id,summary);}
 const original=structuredClone(tree),reads=[];let attempts=0,writes=0,acknowledged=0,afterDelete;
 const session=Session.create({database:db,activeDatabase:()=>db,sessionStorage:{getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)},capture:()=>actor,current:a=>a===actor,canReceive:()=>Policy.allowed({role:actor.role,permissions,kind:'receipt'}),operationId:()=>f.operationId,now:()=>f.stamp,projectSale:Project.create(),readFresh:async path=>{reads.push(path);return get(tree,path);},compareAndUpdate:async request=>{
  attempts++;assert.equal(reads.at(-1),'sisventas/config/stockFlow','race is after final fence read');for(const [p,value]of Object.entries(request.preconditions))assert.deepEqual(get(tree,p),value,'all preconditions are fresh before concurrent deletion');
  const path=target==='sale'?f.sourceSale:target==='order'?f.sourceOrder:'sisventas/compras_resumen/ordenes/'+f.orderKey;
  assert(Object.hasOwn(request.preconditions,path),'deleted source is a genuine precondition');
  put(tree,path,null);afterDelete=structuredClone(tree);
  for(const [p,before]of Object.entries(request.preconditions)){
   try{assert.deepEqual(get(tree,p),before);}catch{throw Object.assign(Error('Synthetic concurrent deletion conflicts at CAS'),{code:'SV_OC_RECEIPT_CONFLICT'});}
  }
  // A successful return is forbidden in these conflicts. This branch is a trap,
  // not a second writer or a positive mock that bypasses the real preconditions.
  for(const [p,value]of Object.entries(request.patch))put(tree,p,value);writes++;acknowledged++;return{committed:true,operationId:request.operationId};
 }});
 const request={orderKey:f.orderKey,expectedRevision:f.order._svReadRevision,lines:structuredClone(f.lines)};
 const prepared=await session.prepare(request);assert.equal(attempts,0);assert.deepEqual(tree,original,'prepare is read only');
 await assert.rejects(session.commit(prepared),{code:'SV_STOCK_WRITE_REJECTED'});
 assert.equal(attempts,1);assert.equal(writes,0);assert.equal(acknowledged,0);assert.equal(cache.size,0,'definitively rejected CAS is not an uncertain receipt');assert.deepEqual(tree,afterDelete,'nothing except the concurrent deletion changed');
 assert.deepEqual(get(tree,f.sourceStock),get(original,f.sourceStock));assert.equal(get(tree,f.sourceStock+'/general'),10);assert.equal(get(tree,f.sourceStock+'/stockFlowRevision'),1);assert.deepEqual(get(tree,'sisventas/pagos'),get(original,'sisventas/pagos'));
 if(target!=='sale'){assert.equal(get(tree,f.sourceSale+'/costoTotal'),14);assert.equal(get(tree,f.sourceSale+'/comisionTotal'),8);}
 if(target!=='order')assert.equal(get(tree,f.sourceOrder+'/recepciones'),null);
 assert.equal((await session.resolve(f.orderKey)).status,'none');assert.equal(attempts,1,'resolution cannot resend');
 await assert.rejects(session.commit(prepared));assert.equal(attempts,1,'consumed handle cannot retry a changed original');assert.deepEqual(tree,afterDelete);
});