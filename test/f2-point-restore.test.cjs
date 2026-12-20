'use strict';
const a=require('node:assert/strict'),test=require('node:test'),{DatabaseSync}=require('node:sqlite');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const {restore,previous}=require('./helpers/f2-point-restore.cjs');
const Port=require('./helpers/oc-point-backup.cjs'),{databaseURL}=require('./helpers/oc-point-command.cjs');
const {get}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
test('both independent preimages survive reversal, including explicit absence and later edits in a disposable fork',async t=>{
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup});
 const prior={receipt:x.db.load()};
 await x.receive();prior.annul=x.db.load();await x.annul();
 const final=x.db.load(),source=new DatabaseSync(x.file,{readOnly:true});
 const version=()=>source.prepare('PRAGMA data_version').get().data_version,start=version();
 const publicKeys={receipt:x.keys.receipt.publicKey,annul:x.keys.annul.publicKey};
 const file=x.file+'.fork';
 await require('node:sqlite').backup(source,file);
 const fork=require('./helpers/oc-integral-sqlite.cjs').open(file);
 const port=Port.open({file,current:x.current,databaseURL,publicKeys});
 const copies={};
 try{
  fork.mutate('sisventas/ventas/s/costoTotal',999);
  fork.mutate('sisventas/ventas/s/later',true);
  fork.mutate('sisventas/ordenes/'+x.orderKey+'/later',true);
  const changed=fork.load();
  for(const purpose of ['receipt','annul']){
   const id=purpose+'01',args={readBackup:port.readBackup,id,purpose,orderKey:x.orderKey,databaseURL,publicKey:publicKeys[purpose]};
   const row=port.readBackup(id),frame=row.backup.frame;
   const copy=copies[purpose]=restore(args);
   let absent=0;
   for(const [path,value] of Object.entries(frame.preconditions)){
    if(path==='sv_labor_guard')a.deepEqual(value,frame.lease);
    else a.deepEqual(value,wire(get(prior[purpose],path)),path);
   }
   a.deepEqual(copy.paths.sort(),Object.keys(frame.patch).sort());
   for(const path of copy.paths){
    const expected=wire(get(prior[purpose],path));
    a.deepEqual(copy.read(path),expected,path);
    if(expected===null)absent++;
   }
   a.ok(absent>=2);a.equal(copy.read('sv_labor_guard'),null);
   const ack='sv_labor_receipts/'+frame.lease.opId;
   a.equal(copy.read(ack),null);
   const missing=structuredClone(frame);delete missing.preconditions[ack];
   a.throws(()=>previous(missing,ack),/missing preimage/);
   a.throws(()=>restore({...args,orderKey:'another'}),/binding/);
   a.throws(()=>restore({...args,readBackup:()=>({...row,backup:{...row.backup,frame:missing}})}),/binding/);
   a.throws(()=>copy.read('sisventas/ventas/unrelated'),/outside operation/);
   a.equal(fork.point('sisventas/ventas/s/costoTotal'),999);
   a.equal(copy.read('sisventas/ventas/s').later,undefined);
   a.equal(copy.read('sisventas/ordenes/'+x.orderKey).later,undefined);
   a.deepEqual(fork.load(),changed);
   t.diagnostic(JSON.stringify({purpose,old:Object.keys(frame.preconditions).length,targets:copy.paths.length,absent}));
  }
  const origin='sv_purchase_receipt_origins/v1/receipt01';
  a.equal(copies.receipt.read(origin),null);
  a.equal(copies.annul.read(origin).operationId,'receipt01');
  a.equal(copies.annul.read(origin).reversedBy,undefined);
  a.equal(get(final,origin).reversedBy,'annul01');
  a.equal(copies.annul.read('sisventas/ventas/s').costoTotal,44);
  a.equal(copies.receipt.read('sisventas/ventas/s').items[0].costoTotalCompra,40);
  a.deepEqual(x.db.load(),final);a.equal(version(),start);
 }finally{for(const db of Object.values(copies))db.close();port.close();fork.close();source.close();}
});
test('a complete signed ancestor can cover absence, sibling paths alone cannot',()=>{
 const f={preconditions:{'rows/a':{present:0,active:false}}};
 a.equal(previous(f,'rows/a/missing'),null);
 a.equal(previous(f,'rows/a/present'),0);a.equal(previous(f,'rows/a/active'),false);
 a.throws(()=>previous(f,'rows/b'),/missing preimage/);
 a.throws(()=>previous(f,'rows'),/missing preimage/);
});
