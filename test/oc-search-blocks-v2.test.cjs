'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {prepare,expand}=require('./helpers/oc-search-blocks-v2.cjs');
const {digest}=require('../cotizador/labor-guard');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {account}=require('./helpers/f8-linked-purchase.cjs');
const Adapter=require('../js/core/purchase-order-receipt-adapter.v1'),Joint=require('../js/core/v4/receipt-joint');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const F=require('../cotizador/sale-financial-dependencies-model');
const buckets=['sv_client_accounts/v1/search/all','sv_client_accounts/v1/search/u_u','sv_client_accounts/v1/searchByStatus/all',
 'sv_client_accounts/v1/searchByStatus/u_u',...['all','collection','payments','u_u'].map(scope=>'sv_commercial_pages/v1/search/'+scope)];
async function setup(t){
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup});
 for(const p of buckets)x.db.mutate(p+'/foreign/k','x'.repeat(100000));
 return x;
}
async function capture(x,purpose){
 const {orderKey}=x,readFresh=async p=>wire(x.db.point(p)),order=await readFresh('sisventas/ordenes/'+orderKey);
 const common={capture:()=>actor,current:()=>true,databaseId:'synthetic-A',cutId:'fixture-cut',readFresh,operationId:()=>purpose+'01'};
 const actor={uid:'u',claims:x.current()},memory=new Map();
 const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 let command;
 const captureOnly=async intent=>{command=intent;throw Error('stop before publish');};
 if(purpose==='receipt'){
  const port=Joint.client(captureOnly,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:common.current,actor,cutId:common.cutId});
  const adapter=Adapter.create({...common,...port,canReceive:common.current,pendingStorage:storage,projectSale:Projection.create()});
  const plan=await adapter.prepare({orderKey,expectedRevision:order._svReadRevision,lines:[
   {index:0,quantity:2,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]});
  await a.rejects(adapter.commit(plan),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 }else{
  const client=require('../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:captureOnly});
  await a.rejects(client.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',
   receiptIds:['receipt01'],quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'}}),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 }
 a.ok(command);return command;
}
test('eight mixed prefixes preserve every term and commit receipt and annul once',async t=>{
 const x=await setup(t);
 for(const purpose of ['receipt','annul']){
  const {ticket,commit}=await prepare(x,purpose,await capture(x,purpose));
  const {conditions,patch,id}=ticket.body,{blocks,general}=conditions;
  const old=expand(conditions);
  if(purpose==='receipt')a.deepEqual(blocks.map(b=>b.prefix).sort(),[...buckets].sort());
  a.equal(blocks.reduce((n,b)=>n+b.terms.length,0),purpose==='receipt'?278:166);
  for(const [p,v]of Object.entries(old))a.deepEqual(x.db.point(p),v,p);
  for(const change of [b=>b.pop(),b=>b.push(b[0]),b=>b[0].terms.pop(),b=>b[0].terms[0][1]=42]){
   const bad=structuredClone(ticket);change(bad.body.conditions.blocks);
   a.throws(()=>commit(bad),/signature/);
  }
  const before=x.db.count();
  a.equal(commit(ticket).committed,true);a.throws(()=>commit(ticket),/busy/);
  a.equal(x.db.count(),before+1);
  for(const [p,v] of Object.entries(patch))a.deepEqual(x.db.point(p),v,p);
  a.deepEqual(JSON.parse(x.db.point('_local_oc/v2/'+digest(id))),ticket);
  for(const p of buckets)a.equal(x.db.point(p+'/foreign/k').length,100000);
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),purpose==='receipt'?44:40);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),purpose==='receipt'?2:0);
  account(x.db.load(),100);
  t.diagnostic(JSON.stringify({purpose,slots:Object.keys(general).length+blocks.length,blocks:blocks.length,checks:Object.keys(old).length,
   targets:Object.keys(patch).length,bytes:Buffer.byteLength(JSON.stringify(ticket))}));
 }
});
const DB=require('./helpers/oc-integral-sqlite.cjs');
for(const purpose of ['receipt','annul'])test(purpose+' rejects second-connection edits across every signed prefix and general OLD',async t=>{
 const x=await setup(t),peer=DB.open(x.file);
 try{
  if(purpose==='annul'){
   const first=await prepare(x,'receipt',await capture(x,'receipt'));first.commit(first.ticket);
  }
  const {ticket,commit}=await prepare(x,purpose,await capture(x,purpose));
  const {blocks,general}=ticket.body.conditions;
  const changes=blocks.map(({prefix,terms})=>[prefix+'/'+terms[0][0],terms[0][1]]);
  for(const p of ['sv_permisos/admin','sisventas/ventas/s','sv_sale_financial_dependencies/v1/coverage','sv_client_history/v1/state','sv_labor_guard']){
   a.ok(Object.hasOwn(general,p),p);changes.push([p,general[p]]);
  }
  const missing=Object.keys(general).find(p=>general[p]===null&&p.startsWith('sv_purchase_requests/'));
  a.ok(missing);changes.push([missing,null]);
  const base=x.db.count();
  for(const [p,v] of changes){
   const conflict=v===null?{concurrent:true}:null;
   peer.mutate(p,conflict);
   const before=digest(x.db.load());
   a.throws(()=>commit(ticket),/stale|busy/);
   a.equal(digest(peer.load()),before);a.equal(peer.count(),base);
   a.equal(peer.point('_local_oc/v2/'+digest(ticket.body.id)),null);
   peer.mutate(p,v);
  }
  const bad=structuredClone(ticket);
  bad.body.patch['sisventas/ventas/s'].costoTotal=999;
  a.throws(()=>commit(bad),/signature/);
  a.equal(peer.count(),base);
  t.diagnostic(JSON.stringify({purpose,conflicts:changes.length}));
 }finally{peer.close();}
});
test('typed terms, duplicate suffix and independent domain caps',()=>{
 const prefix=buckets[0],terms=[['a/id',null],['b/id',false],['c/id',0]];
 const blocks=[{prefix,terms}];
 a.deepEqual(Object.values(expand({general:{},blocks})),[null,false,0]);
 a.throws(()=>expand({general:{},blocks:[{prefix,terms:[terms[0],terms[0]]}]}),/term/);
 const general=Object.fromEntries(Array.from({length:320},(_,i)=>['record/'+i,null]));
 a.throws(()=>expand({general,blocks}),/slots/);
 const many=buckets.slice(0,6).sort().map(prefix=>({prefix,terms:Array.from({length:60},(_,i)=>['term/'+String(100+i),true])}));
 a.throws(()=>expand({general:{},blocks:many}),/term/);
 a.throws(()=>expand({general:{},blocks:[{prefix,terms:[['a/id','x'.repeat(16384)]]}]}),/prefix/);
});
