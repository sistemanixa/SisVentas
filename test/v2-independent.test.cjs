'use strict';
const a=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs');
const {prepare,expand}=require('./helpers/oc-search-blocks-v2.cjs');
const {digest}=require('../cotizador/labor-guard');
const src=fs.readFileSync(require.resolve('./oc-search-blocks-v2.test.cjs'),'utf8');
const {setup,capture}=new Function('require',src.slice(0,src.indexOf("test('eight mixed"))+';return {setup,capture}')(require);
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
async function begin(t,purpose,change){
 const x=await setup(t);
 if(purpose==='annul'){
  const seed=await prepare(x,'receipt',await capture(x,'receipt'));seed.commit(seed.ticket);
 }
 const intent=await capture(x,purpose),orig=x.current;
 let active=false,n=0;
 x.current=()=>{const c=orig();if(active&&change)change(c,++n);return c;};
 const api=await prepare(x,purpose,intent);
 active=true;
 return {x,...api};
}
for(const purpose of ['receipt','annul']){
 test(purpose+' independent V2 commercial image',async t=>{
  const {x,ticket,commit}=await begin(t,purpose);
  const {conditions,patch,id}=ticket.body,pre=x.db.load();
  const flat={...conditions.general};
  for(const {prefix,terms} of conditions.blocks)for(const [suffix,value] of terms){
   const path=prefix+'/'+suffix;a.ok(!Object.hasOwn(flat,path));flat[path]=value;
  }
  a.deepEqual(flat,expand(conditions));
  const {get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
  for(const [p,value] of Object.entries(flat))a.deepEqual(value,get(pre,p),p);
  a.ok(bytes(ticket)<=262144);
  const expected=structuredClone(pre);
  for(const [p,v] of Object.entries(patch)){a.ok(Object.hasOwn(flat,p),p);set(expected,p,v);}
  set(expected,'_local_oc/v2/'+digest(id),JSON.stringify(ticket));
  commit(ticket);
  const {wire}=require('./helpers/v4-oc-lease-local.cjs');
  const post=x.db.load();
  a.equal(digest(wire(post)),digest(wire(expected)));
  const order='sisventas/ordenes/'+x.orderKey,sale='sisventas/ventas/s',stock='sisventas/inventario_operativo/p0';
  for(const p of [order,sale,stock])a.equal(get(post,p)._svReadRevision,(get(pre,p)._svReadRevision??0)+1,p);
  a.deepEqual(get(post,sale).ordenesCompraIds,[x.orderKey]);
  a.equal(get(post,order).ventaFbKey,'s');
  t.diagnostic(JSON.stringify({bytes:bytes(ticket),checks:Object.keys(flat).length,targets:Object.keys(patch).length}));
 });
 for(const mode of ['session','role','access','late','live-session','cut','size'])test(purpose+' reject '+mode,async t=>{
  const {x,ticket,commit}=await begin(t,purpose,(c,n)=>{
   if(mode==='live-session'&&n===3)c.sessionId='demo-renewed01';
   if(mode==='access'||(mode==='late'&&n===3))c.svAccessVersion++;
  });
  if(mode==='session')x.sessionId='demo-renewed01';
  if(mode==='role')x.db.mutate('sv_chat_roles/u/rol','otro');
  if(mode==='cut')x.db.mutate('sv_purchase_protocol/config/paymentHistorySession','demo-renewed01');
  if(mode==='size')ticket.extra='x'.repeat(262145-bytes({...ticket,extra:''}));
  const prior=digest(x.db.load()),count=x.db.count();
  let error;
  try{commit(ticket);}catch(e){error=e.message;}
  t.diagnostic(JSON.stringify({error,bytes:bytes(ticket),writes:x.db.count()-count}));
  a.equal(x.db.count(),count);
  a.equal(digest(x.db.load()),prior);a.ok(error);if(mode==='role')a.match(error,/stale sv_chat_roles/);if(mode==='cut')a.match(error,/stale sv_purchase_protocol/);if(mode==='live-session'||mode==='late')a.equal(error,'final');
 });
}
