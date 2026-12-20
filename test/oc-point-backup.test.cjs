'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {oc,createOCKeys}=require('./helpers/v4-oc-signed-tree.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs'),Port=require('./helpers/oc-point-backup.cjs');
const {digest}=require('../cotizador/labor-guard');
async function fixture(t){
 const {before}=await capture('linked');await install(before);
 before.sv_access_resets.actor.version=1;
 const initial=wire(before),keys=createOCKeys(),claims={uid:'actor',svAccessVersion:1},current=()=>claims;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'points-')),file=path.join(dir,'test.sqlite');
 const db=DB.open(file,initial),databaseURL='http://127.0.0.1:9909/?ns=demo-shared-4a';
 const open=()=>Port.open({file,current,databaseURL,publicKeys:{receipt:keys.receipt.publicKey,annul:keys.annul.publicKey}});
 let port=open(),packet,conflict,stats;
 const data=()=>{const {_local_oc,...tree}=db.load();return wire(tree);};
 // Full views are only the existing fixture's planner and parity oracle.
 const lab={databaseURL,read:async()=>({data:data(),revision:db.count()+1}),commit:async q=>{
  packet=q;
  conflict?.(q);
  try{stats=port.commitWithBackup(q);}catch(e){t.diagnostic(e.message);throw e;}
  throw Error('lost acknowledgement');
 }};
 const request={orderKey:'order',expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:initial.sisventas.ordenes.order.items[0]}]};
 const run=(purpose,hook)=>{conflict=hook;return oc({purpose,lab,current,keys:keys[purpose],request,operationId:purpose+'01'});};
 t.after(()=>{port.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {file,run,db,claims,data,read:id=>port.readBackup(id),replay:()=>port.commitWithBackup(packet),restart:()=>{port.close();port=open();},stats:()=>stats};
}
test('point backup atomic with signed linked receipt and annul under both indexes',async t=>{
 const x=await fixture(t);
 for(const purpose of ['receipt','annul']){
  const prior=x.data();
  const out=await x.run(purpose);
  a.deepEqual(x.data(),out.tree);
  x.restart();
  const id=purpose+'01',proof=x.read(id);
  a.equal(proof.receipt.result.operationId,id);
  a.equal(x.data().sisventas.ventas.sale.costoTotal,purpose==='receipt'?24:14);
  a.equal(proof.backup.frame.preconditions['sisventas/ventas/sale'].costoTotal,prior.sisventas.ventas.sale.costoTotal);
  a.throws(x.replay,/duplicate/);
  a.deepEqual(x.read(id),proof);
  t.diagnostic(JSON.stringify(x.stats()));
 }
 a.equal(x.db.count(),2);a.equal(x.read('receipt01').receipt.result.operationId,'receipt01');
 x.db.mutate('_local_oc/backups/'+digest('annul01'),'{}');
 a.throws(()=>x.read('annul01'));
});
for(const purpose of ['receipt','annul']){
 for(const race of ['busy','sale','permission','body','rollback'])test(purpose+' rejects '+race+' without partial backup or receipt',async t=>{
  const x=await fixture(t);
  if(purpose==='annul')await x.run('receipt');
  const count=x.db.count();
  let before;
  await a.rejects(x.run(purpose,q=>{
   if(race==='busy')x.db.mutate('sv_labor_guard',{opId:'winner'});
   if(race==='sale')x.db.mutate('sisventas/ventas/sale/costoTotal',99);
   if(race==='permission')x.db.mutate('sv_permisos/'+q.init.demoFrame.frame.role+'/indiceRevision',q.init.demoFrame.frame.permissionRevision+1);
   if(race==='body')q.init.body='{}';
   if(race==='rollback'){
    const db=new (require('node:sqlite').DatabaseSync)(x.file);
    try{db.exec("CREATE TRIGGER fail_ack BEFORE INSERT ON oc_ack BEGIN SELECT RAISE(ABORT,'after backup'); END");}
    finally{db.close();}
   }
   before=x.db.load();
  }));
  a.ok(before);a.deepEqual(x.db.load(),before);a.equal(x.db.count(),count);
  a.equal(x.read(purpose+'01'),null);
 });
}
test('recovered evidence requires live authority and unchanged receipt',async t=>{
 const x=await fixture(t);await x.run('receipt');
 const row=x.read('receipt01'),p='sv_labor_receipts/'+row.backup.frame.lease.opId;
 x.claims.svAccessVersion=2;a.throws(()=>x.read('receipt01'),/session/);
 x.claims.svAccessVersion=1;
 x.db.mutate(p+'/actorUid','other');a.throws(()=>x.read('receipt01'),/receipt/);
 x.db.mutate(p,row.receipt);
 x.db.mutate('sv_chat_roles/actor/activo',false);a.throws(()=>x.read('receipt01'),/authority/);
});
