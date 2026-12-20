'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const buckets=['sv_client_accounts/v1/search/all','sv_client_accounts/v1/search/u_u','sv_client_accounts/v1/searchByStatus/all',
 'sv_client_accounts/v1/searchByStatus/u_u',...['all','collection','payments','u_u'].map(scope=>'sv_commercial_pages/v1/search/'+scope)];
async function setup(t,foreign,beforeApply){
 const plan=new Map(),exact=[],committed=new Set();
 const x=await fixture(t,{beforeApply(){beforeApply?.(x,plan);},storeFactory(file,base){
  const s=Store.open(file,base);
  const wrap=(tx,writer)=>({...tx,read(p){
   const bucket=buckets.find(b=>p===b||p.startsWith(b+'/'));
   if(bucket){a.notEqual(p,bucket);a.ok(!p.includes('foreign'));}
   const v=tx.read(p);
   if(bucket){if(writer)committed.add(p);else plan.set(p,v);}
   return v;
  },exactSearch(p,v){if(writer)exact.push(p);return tx.exactSearch(p,v);}});
  return {...s,snapshot:()=>wrap(s.snapshot(),false),atomic:fn=>s.atomic(tx=>fn(wrap(tx,true)))};
 }});
 for(const p of foreign)x.db.mutate(p+'/foreign/k','Z'.repeat(100000));
 return {x,plan,exact,committed};
}
test('F2 existing unrelated terms remain isolated, every search OLD remains checked',async t=>{
 const foreign=[buckets[0],buckets[2],buckets[4]];
 const {x,plan,exact,committed}=await setup(t,foreign);
 await x.receive();
 const frame=x.readOC('receipt01').backup.frame;
 const old=frame.preconditions;
 a.ok(Object.keys(old).length<=320);
 for(const [path,v] of plan){
  const prefix=path.split('/').slice(0,4).join('/');
  if(foreign.includes(prefix)){
   a.ok(Object.hasOwn(old,path)&&committed.has(path));a.deepEqual(old[path],v);
  }else{
   a.ok(exact.includes(prefix));
   const value=path.split('/').slice(4).reduce((node,k)=>node?.[k],old[prefix])??null;
   a.deepEqual(value,v);
  }
 }
 a.equal(plan.size,278);
 // Representation study only. Never pass this draft to either signer or receiver.
 const blocks=buckets.map(prefix=>({prefix,leaves:[...plan].filter(([p])=>p.startsWith(prefix+'/'))
  .map(([p,v])=>[p.slice(prefix.length+1),v]).sort(([a],[b])=>a<b?-1:a>b?1:0)}));
 const decoded=new Map();
 for(const {prefix,leaves} of blocks)for(const [suffix,value] of leaves){
  const path=prefix+'/'+suffix;
  a.ok(!decoded.has(path));decoded.set(path,value);
 }
 a.deepEqual(decoded,plan);
 const other=Object.fromEntries(Object.entries(old).filter(([p])=>!buckets.some(b=>p===b||p.startsWith(b+'/'))));
 const fine=new Set([...plan.keys()].map(p=>p.split('/').slice(0,5).join('/')));
 const base=Object.keys(other).length;
 a.equal(base,145);a.equal(fine.size,224);
 a.ok(base+fine.size>320);
 const size=Buffer.byteLength(JSON.stringify({...frame,schema:2,preconditions:other,searchBlocks:blocks}));
 a.ok(size<=262144);
 t.diagnostic(JSON.stringify({base,allLeaves:base+plan.size,finer:base+fine.size,proposalSlots:base+blocks.length,proposalBytes:size}));
 t.diagnostic(JSON.stringify({search:plan.size,individual:committed.size,buckets:exact.length,conditions:Object.keys(old).length}));
 await x.annul();a.equal(x.db.count(),5);
 for(const p of foreign)a.equal(x.db.point(p+'/foreign/k').length,100000);
});
test('F2 concurrent change of an individual signed search OLD vetoes receipt',async t=>{
 let changed;
 const {x}=await setup(t,[buckets[0]],(ctx,plan)=>{
  const path=[...plan.keys()].find(p=>p.startsWith(buckets[0]+'/'));
  ctx.db.mutate(path,plan.get(path)===null?true:null);
  changed=ctx.db.load();
 });
 await a.rejects(x.receive());a.ok(changed);a.deepEqual(x.db.load(),changed);a.equal(x.db.count(),3);
});
test('F2 all prefixes shared block before commit if exact coverage cannot fit',async t=>{
 let attempted=false;
 const {x,plan}=await setup(t,buckets,()=>{attempted=true;});
 await a.rejects(x.receive());a.equal(attempted,false);a.equal(x.db.count(),3);
 a.equal(plan.size,278);
 t.diagnostic(JSON.stringify({terms:new Set([...plan.keys()].map(p=>p.split('/').slice(0,5).join('/'))).size}));
});

test('an unavailable proof is not evidence of absence',async t=>{
 let called=false;
 const x=await fixture(t,{storeFactory(file,base){
  const store=Store.open(file,base);
  return {...store,snapshot(){
   const s=store.snapshot();
   return {...s,exactSearch(){called=true;throw Error('unavailable');}};
  }};
 }});
 const before=x.db.load();
 await a.rejects(x.receive());a.ok(called);a.deepEqual(x.db.load(),before);
});

const sharedThree=[buckets[0],buckets[2],buckets[4]];
for(const prefix of sharedThree)test('F2 post-sign stale leaf with three shared prefixes '+prefix,async t=>{
 let changed,path;
 const {x,committed}=await setup(t,sharedThree,(ctx,plan)=>{
  path=[...plan.keys()].find(p=>p.startsWith(prefix+'/')&&plan.get(p)!==null);
  a.ok(path);
  ctx.db.mutate(path,null);
  changed=ctx.db.load();
 });
 await a.rejects(x.receive());
 a.ok(changed&&committed.has(path));
 a.deepEqual(x.db.load(),changed);
 a.equal(x.db.count(),3);
 a.equal(x.db.one('receipt01'),null);
 for(const p of sharedThree)a.equal(x.db.point(p+'/foreign/k'),'Z'.repeat(100000));
});
test('F2 post-sign foreign change stays outside all three signed prefixes',async t=>{
 const {x,plan,committed}=await setup(t,sharedThree,ctx=>{
  for(const p of sharedThree)ctx.db.mutate(p+'/foreign/k','other-sale-after-sign');
 });
 await x.receive();
 const {backup}=x.readOC('receipt01'),old=backup.frame.preconditions;
 a.equal(x.db.count(),4);
 a.doesNotMatch(JSON.stringify(backup),/foreign\/k|other-sale-after-sign|Z{1000}/);
 for(const p of sharedThree){
  a.equal(x.db.point(p+'/foreign/k'),'other-sale-after-sign');
  a.ok(!Object.hasOwn(old,p));
  const keys=[...plan.keys()].filter(k=>k.startsWith(p+'/'));
  a.ok(keys.length);
  for(const k of keys){
   a.ok(committed.has(k)&&Object.hasOwn(old,k));
   a.deepEqual(old[k],plan.get(k));
  }
 }
 t.diagnostic('signed OLD '+Object.keys(old).length);
});
