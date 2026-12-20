'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {prepare,expand}=require('./helpers/oc-search-blocks-v2.cjs');
const {digest}=require('../cotizador/labor-guard');

const {account}=require('./helpers/f8-linked-purchase.cjs');
const {capture,buckets}=require('./helpers/oc-blocks-operator.cjs');
async function setup(t){
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup});
 for(const p of buckets)x.db.mutate(p+'/foreign/k','x'.repeat(100000));
 return x;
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
  const before=x.db.count(),session=x.sessionId;
  x.sessionId='otra';
  try{a.throws(()=>commit(ticket),/signature/);}finally{x.sessionId=session;}
  a.throws(()=>commit({...ticket,extra:0}),/envelope/);
  const badEnvelope={...ticket,extra:''};
  badEnvelope.extra='z'.repeat(262145-Buffer.byteLength(JSON.stringify(badEnvelope)));
  a.throws(()=>commit(badEnvelope),/budget/);
  a.equal(x.db.count(),before);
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
