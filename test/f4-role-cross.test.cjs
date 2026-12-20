'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Group=require('./helpers/f4-controller-port.cjs'),Site=require('./helpers/f4-site-port.cjs');
const Controller=require('../js/core/v4/admin-delete-controller');
const Point=require('./helpers/f4-point.cjs'),DB=require('./helpers/oc-integral-sqlite.cjs');
const {digest}=require('../cotizador/labor-guard');
const roles=['admin','administrativo','vendedor','tecnico_vendedor','tecnico'];
async function lab(t,scope,rows=new Map()){
 const initial=await require('./helpers/oc-preparation-seed.cjs')(t,100,'demo-pagos123');
 await require('./helpers/f8-clients-chain.cjs').setup(initial);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scope-f4-')),file=path.join(dir,'fresh.sqlite');
 const actor={uid:'u',authUid:'u',sessionId:'demo-pagos123',accessVersion:1};
 const opts={file,kind:'v4-fictional',session:()=>({...actor})};
 const cleanup=[];t.after(()=>{for(const close of cleanup.reverse())close();fs.rmSync(dir,{recursive:true,force:true});});
 await Point.seed({...opts,initial});
 if(scope==='domicilio')await Site.prepareSites({...opts,initial});
 const db=DB.open(file);cleanup.push(()=>db.close());
 const storage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};
 const target={scope,groupKey:'demoSites',...(scope==='grupo'?{}:{clientKey:'demoSecond'})};
 const state=()=>[digest(db.load()),db.count()];
 function open(checkpoint){
  const host=(scope==='grupo'?Group:Site).open({...opts,storage,checkpoint,clientKey:'demoSecond',
   selection:()=>({target,primary:'demoMain',keys:['demoMain','demoKeep','demoSecond']})});
  const api=Controller.create(host.port);cleanup.push(()=>{api.dispose();host.close();});
  return {api,port:host.port,preview:()=>api.preview(api.request(target)),base:host.port.databaseId};
 }
 return {db,rows,open,state,actor};
}
const denied=e=>/^F4_/.test(e.message);
async function withdrawn(fresh,ref){
 const ticket=Controller.ticket(ref);
 await a.rejects(fresh.port.send('resolve',ticket),denied);
 await a.rejects(fresh.port.send('backup',ticket),denied);
 await a.rejects(fresh.api.resolve(ref,{pendingOnly:true}),{code:'SV_DELETE_SESSION'});
 a.throws(()=>fresh.api.pending(),{code:'SV_DELETE_SESSION'});
 a.throws(()=>fresh.api.backup(ref),{code:'SV_DELETE_SESSION'});
}
for(const scope of ['grupo','domicilio']){
 for(const role of roles)test(scope+' authority '+role,async t=>{
  const x=await lab(t,scope),revoked=role!=='admin';
  const one=x.open(),ref=await one.preview();
  if(revoked)x.db.mutate('sv_chat_roles/u/rol',role);
  const before=x.state();
  const ack=await one.api.confirm(ref);
  if(!revoked){
   a.equal(ack.status,'committed');
   const fresh=x.open();
   a.deepEqual(await fresh.api.resolve(ack),ack);
   a.deepEqual(await fresh.api.backup(ack),ack);
   a.equal(x.rows.size,0);return;
  }
  a.equal(ack.status,'unknown');
  const fresh=x.open(),journal=[...x.rows];
  a.equal(journal.length,1);
  await withdrawn(fresh,ref);
  a.deepEqual([...x.rows],journal);
  a.deepEqual(x.state(),before);a.equal(x.db.one(ref.id),null);
  const y=await lab(t,scope);
  y.db.mutate('sv_chat_roles/u/rol',role);
  const snapshot=y.state();
  await a.rejects(y.open().preview(),denied);
  a.deepEqual(y.state(),snapshot);
 });
 test(scope+' committed receipt, other base and later revocation',async t=>{
  const x=await lab(t,scope);
  const p=x.open(stage=>{if(stage==='committed')throw Error('lost');});
  const ref=await p.preview();a.equal((await p.api.confirm(ref)).status,'unknown');
  a.ok(x.db.one(ref.id));const rows=[...x.rows];
  const y=await lab(t,scope,x.rows),other=y.open(),before=y.state();
  a.notEqual(other.base,p.base);a.equal(other.api.pending(),null);
  await a.rejects(other.api.resolve(ref,{pendingOnly:true}),{code:'SV_DELETE_JOURNAL'});
  await a.rejects(other.api.resolve(ref),denied);
  await a.rejects(other.api.backup(ref),denied);
  a.deepEqual(y.state(),before);
  for(const role of roles.slice(1)){
   x.db.mutate('sv_chat_roles/u/rol',role);
   const prior=x.state(),fresh=x.open();
   await withdrawn(fresh,ref);
   a.deepEqual([...x.rows],rows);a.deepEqual(x.state(),prior);
   a.throws(()=>x.open().api.pending(),{code:'SV_DELETE_SESSION'});
   const ctx={SVAdminDeleteControllerV4:Controller},messages=[];
   require('node:vm').runInNewContext(fs.readFileSync(require.resolve('../js/core/v4/client-group-review.js'),'utf8'),ctx);
   await ctx.SVClientGroupReview.review({port:fresh.port,current:fresh.port.current,target:ref.target,
    ask:m=>{messages.push(m);return false;},report:a.fail});
   for(const m of messages){
    a.ok(!m.includes(ref.reviewHash));
    a.doesNotMatch(m,/demoSites|demoMain|demoSecond|credenciales|confirmada|respaldo/i);
   }
   a.deepEqual([...x.rows],rows);a.deepEqual(x.state(),prior);
   a.deepEqual(messages,[]);
  }
 });
 test(scope+' session changed inside transaction',async t=>{
  const x=await lab(t,scope);
  let staged=false;
  const p=x.open(stage=>{if(stage==='staged'){staged=true;x.actor.sessionId='ended';}});
  const ref=await p.preview(),before=x.state();
  await a.rejects(p.api.confirm(ref),{code:'SV_DELETE_SESSION'});
  a.ok(staged);a.deepEqual(x.state(),before);a.equal(x.db.one(ref.id),null);
  a.equal(x.rows.size,1);
 });
}
