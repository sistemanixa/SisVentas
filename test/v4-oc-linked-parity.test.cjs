'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {open}=require('./helpers/oc-integral-sqlite.cjs'),{local:storage}=require('./helpers/oc-durable-client.cjs');
const {local,install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const {client}=require('./helpers/v4-oc-client-flow.cjs');
const {fixture}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {check}=require('./helpers/v4-oc-linked-parity.cjs');
const {digest}=require('../cotizador/labor-guard');
test('una misma OC pagada, cierre y reversión consecutivos con ambos índices en tres vías',async t=>{
 const {before}=await capture('linked');await install(before);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'linked-test-'));
 const db=open(path.join(dir,'business.sqlite'),before),store=storage(dir,true);
 t.after(()=>{db.close();store.close();fs.rmSync(dir,{recursive:true,force:true});});
 const {request}=await fixture();request.orderKey='order';request.expectedRevision=2;
 Object.assign(request.lines[0],{expectedItem:before.sisventas.ordenes.order.items[0],quantity:2,unitCost:12});
 const reference=[];
 for(const kind of ['receipt','annul']){
  const previous=db.load();
  const p=spawnSync(process.execPath,[require.resolve('./helpers/oc-integral-process.cjs')],{cwd:dir,encoding:'utf8',
   input:JSON.stringify({kind,action:'submit',op:kind+'01',request})});
  a.equal(p.status,0,p.stderr);a.equal(JSON.parse(p.stdout).result?.status,'committed',p.stdout);
  reference.push(await check(db.load(),kind,previous));
 }
 a.equal(db.count(),2);
 for(const indexedLeaves of [false,true]){
  let previous=structuredClone(before);
  for(const phase of ['receipt','annul']){
   const c=client({drop:true});
   const f=local({kind:'linked',phase,inventoryLeaves:true,verifiedOperator:true,indexedLeaves,clientFlow:c.clientFlow,
    prepareSeed:async tree=>{for(const k of Object.keys(tree))delete tree[k];Object.assign(tree,structuredClone(previous));},
    authorizeFrame:async({frameHash,...body})=>({frameHash,approved:digest(body)===frameHash&&body.purpose===phase&&body.orderKey==='order'})});
   const r=await f.run();a.equal(r.reply.status,200);
   const after=structuredClone(f.tree());
   a.deepEqual(await check(after,phase,previous),reference[phase==='receipt'?0:1]);
   a.equal((await c.resolve()).status,'committed');a.equal(c.posts.length,1);a.equal(r.attempts(),1);
   a.deepEqual(f.tree(),after);previous=after;
   t.diagnostic(JSON.stringify({phase,indexedLeaves,targets:Object.keys(r.patch).length}));
  }
 }
});
