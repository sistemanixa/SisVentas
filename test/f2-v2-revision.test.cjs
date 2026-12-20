'use strict';
const a=require('node:assert/strict'),test=require('node:test');
const {spawnSync}=require('node:child_process');
const {DatabaseSync}=require('node:sqlite');
const {digest}=require('../cotizador/labor-guard');
const S=require('../cotizador/purchase-receipt-sqlite-v4');
const {base}=require('./helpers/oc-integral-sqlite.cjs');
const R=require('./helpers/f2-v2-revision.cjs');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {capture}=require('./helpers/oc-blocks-operator.cjs');
const {setup}=require('./helpers/f8-clients-chain.cjs');
const {arm,resume}=require('./helpers/f4-point-resume.cjs');
const Group=require('./helpers/f4-point.cjs');
const child=`
 const {createPublicKey}=require('node:crypto');
 const x=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const publicKeys=Object.fromEntries(Object.entries(x.keys).map(([p,key])=>[p,createPublicKey(key)]));
 const r=require(process.argv[1]).recover({...x,publicKeys,current:()=>x.actor,session:()=>x.sessionId});
 process.stdout.write(JSON.stringify(r));`;
function restart(x,purpose,intent,expected){
 const keys=Object.fromEntries(['receipt','annul'].map(p=>[p,x.keys[p].publicKey.export({type:'spki',format:'pem'})]));
 const input={file:x.file,actor:x.current(),keys,sessionId:x.sessionId,orderKey:x.orderKey,id:intent.operationId,purpose,binding:digest(intent)};
 const r=spawnSync(process.execPath,['-e',child,require.resolve('./helpers/f2-v2-revision.cjs')],
  {encoding:'utf8',input:JSON.stringify(input),windowsHide:true});
 a.equal(r.status,0,r.stderr);
 a.deepEqual(JSON.parse(r.stdout),{status:'replay',operationId:input.id,committed:true,decisionRevision:expected});
}
async function seed(t,install){
 return fixture(t,{setup,afterSeed:async params=>{
  R.install(params.file);await install?.(params);
 }});
}
function keys(x){return {receipt:x.keys.receipt.publicKey,annul:x.keys.annul.publicKey};}
test('V2 monotonic revision with F4 interleaved and public-key recovery in new processes',async t=>{
 let opts;
 const x=await seed(t,async({file,initial,current,sessionId})=>{
  opts={file,kind:'v4-fictional',initial,session:()=>({uid:current().uid,authUid:'u',sessionId,accessVersion:1})};
  await Group.install(opts);
 });
 a.equal(R.state(x.file).revision,3);
 a.throws(()=>R.install(x.file),/existing history/);
 const api=Group.open(opts);
 const intents={};
 try{
  const review=await api.refreshPrepared();
  arm({...opts,publicKeys:keys(x)},review);
  for(const [purpose,revision] of [['receipt',4],['annul',6]]){
   await capture(x,purpose,async intent=>{
    intents[purpose]=structuredClone(intent);
    const {commit,ticket}=await R.plan(x,purpose,intent);
    const ack=commit(ticket);
    a.equal(ack.decisionRevision,revision);
    a.throws(()=>commit(ticket),/revision conflict/);
    return ack;
   });
   restart(x,purpose,intents[purpose],revision);
   if(purpose==='receipt'){
    a.throws(()=>api.confirm(review));
    const ticket=resume({...opts,initial:undefined});
    api.confirm(ticket);
    a.equal(R.state(x.file).revision,5);
   }
  }
  restart(x,'receipt',intents.receipt,4);
  a.equal(x.db.count(),6);
  a.equal(R.state(x.file).revision,6);
  a.equal(x.db.point('sisventas/ventas/s/costoTotal'),40);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),0);
  const q={file:x.file,current:x.current,session:()=>x.sessionId,publicKeys:keys(x),id:'receipt01',
   purpose:'receipt',orderKey:x.orderKey,binding:digest(intents.receipt)};
  a.throws(()=>R.recover({...q,binding:digest({...intents.receipt,extra:true})}),/binding/);
  a.throws(()=>R.recover({...q,session:()=>x.sessionId+'x'}),/session/);
  a.throws(()=>R.recover({...q,current:()=>({...x.current(),uid:'other'})}),/actor/);
  const db=new DatabaseSync(x.file);
  try{
   a.throws(()=>db.exec('UPDATE f2_log SET rev=7 WHERE rev=4'),/immutable/);
   a.throws(()=>db.exec("DELETE FROM oc_ack WHERE id='receipt01'"),/immutable/);
   a.throws(()=>db.exec("INSERT OR REPLACE INTO oc_ack SELECT * FROM oc_ack WHERE id='receipt01'"),/immutable/);
   a.throws(()=>db.exec("INSERT OR REPLACE INTO f2_log SELECT * FROM f2_log WHERE rev=4"),/immutable/);
   db.exec('DROP TRIGGER f2_append');
   a.throws(()=>R.recover(q),/metadata/);
  }finally{db.close();}
 }finally{api.close();}
});
test('unrelated decision invalidates prepared revision, post-insert rollback does not consume it',async t=>{
 const x=await seed(t);
 const intent=await capture(x,'receipt');
 const stale=await R.plan(x,'receipt',intent);
 const peer=S.open(x.file,base);
 try{
  peer.atomic(tx=>tx.insert({operationId:'other',committed:true}));
  a.throws(()=>stale.commit(stale.ticket),/revision conflict/);
  a.equal(x.db.one('receipt01'),null);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),0);
  const factory=(...args)=>{
   const s=S.open(...args);
   return {...s,atomic:fn=>s.atomic(tx=>{fn(tx);throw Error('rollback');})};
  };
  const abort=await R.plan({...x,storeFactory:factory},'receipt',intent);
  a.throws(()=>abort.commit(abort.ticket),/rollback/);
  a.equal(x.db.one('receipt01'),null);
  a.equal(x.db.point('sv_labor_guard'),null);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),0);
  a.equal(R.state(x.file).revision,4);
  a.throws(()=>peer.atomic(tx=>tx.insert({operationId:'legacy',frameHash:'no-revision'})),/revision conflict/);
  const next=await R.plan(x,'receipt',intent);
  a.equal(next.commit(next.ticket).decisionRevision,5);
  restart(x,'receipt',intent,5);
 }finally{peer.close();}
});
test('V2 writer exits before and after commit, fresh process reopens the original revision',async t=>{
 const x=await seed(t);
 const intent=await capture(x,'receipt');
 const issue=`
 const {generateKeyPairSync}=require('node:crypto');
 const {file,sessionId,actor,intent,abort}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
 const Store=require(process.argv[2]);
 const keys={receipt:generateKeyPairSync('ed25519')};
 function storeFactory(...args){
  const s=Store.open(...args);
  return {...s,atomic:fn=>s.atomic(tx=>{
   const result=fn(tx);
   if(abort)process.exit(75);
   return result;
  })};
 }
 const host={file,sessionId,keys,storeFactory,current:()=>actor};
 require(process.argv[1]).plan(host,'receipt',intent).then(({commit,ticket})=>{
  require('node:fs').writeSync(1,keys.receipt.publicKey.export({type:'spki',format:'pem'}));
  commit(ticket);
  process.exit(76);
 });`;
 for(const abort of [true,false]){
  const args=['-e',issue,require.resolve('./helpers/f2-v2-revision.cjs'),require.resolve('../cotizador/purchase-receipt-sqlite-v4')];
  const input=JSON.stringify({file:x.file,sessionId:x.sessionId,actor:x.current(),intent,abort});
  const child=spawnSync(process.execPath,args,{input,encoding:'utf8',windowsHide:true});
  a.equal(child.status,abort?75:76,child.stderr);
  a.equal(R.state(x.file).revision,abort?3:4);
  a.equal(x.db.count(),abort?3:4);
  a.equal(x.db.point('sisventas/inventario_operativo/p0/general'),abort?0:2);
  if(!abort){
   const publicOnly={receipt:{publicKey:require('node:crypto').createPublicKey(child.stdout)},annul:{publicKey:x.keys.annul.publicKey}};
   restart({...x,keys:publicOnly},'receipt',intent,4);
   a.equal(x.db.count(),4);
  }
 }
});
