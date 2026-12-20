'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createOCKeys}=require('./helpers/v4-oc-signed-tree.cjs');
const {wire}=require('./helpers/v4-oc-lease-local.cjs');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs');
const {install}=require('./helpers/v4-oc-rtdb-lab.cjs');
const DB=require('./helpers/oc-integral-sqlite.cjs'),Command=require('./helpers/oc-point-command.cjs');
const Joint=require('../js/core/v4/receipt-joint'),Adapter=require('../js/core/purchase-order-receipt-adapter.v1');
const Projection=require('../js/core/purchase-order-sale-projection.v1');
const F=require('../cotizador/sale-financial-dependencies-model');
async function setup(t){
 const {before}=await capture('linked');await install(before);before.sv_access_resets.actor.version=1;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'point-command-')),file=path.join(dir,'test.sqlite');
 const db=DB.open(file,wire(before)),keys=createOCKeys(),claims={uid:'actor',svAccessVersion:1};
 const current=()=>({...claims}),identity={uid:'actor',claims:current()},active=()=>claims.svAccessVersion===1;
 const ports=new Set(),open=beforeApply=>{const p=Command.open({file,current,keys,beforeApply});ports.add(p);return p;};
 t.after(()=>{for(const p of ports)p.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
 const readFresh=async p=>wire(db.point(p)),orderKey='order',cutId='fixture-cut';
 async function operator(purpose,send){
  const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  const common={capture:()=>identity,current:active,databaseId:new URL(Command.databaseURL).searchParams.get('ns'),cutId,readFresh,operationId:()=>purpose+'01'};
  const order=await readFresh('sisventas/ordenes/order');
  if(purpose==='receipt'){
   const port=Joint.client(send,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:active,actor:identity,cutId});
   const adapter=Adapter.create({...common,...port,canReceive:active,pendingStorage:storage,projectSale:Projection.create()});
   await adapter.commit(await adapter.prepare({orderKey,expectedRevision:2,lines:[{index:0,quantity:2,unitCost:12,providerKey:'provider',provider:'Proveedor',expectedItem:order.items[0]}]}));
  }else{
   const client=require('../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:send});
   await client.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',
    receiptIds:['receipt01'],quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'}});
  }
  a.equal(memory.size,0);
 }
 return {file,open,db,claims,operator};
}
test('real UMD intents, lost replies, later revision and immutable terminal identity',async t=>{
 const {open,db,claims,operator}=await setup(t);
 let calls=0;const writer=open(()=>calls++),commands={};
 for(const purpose of ['receipt','annul']){
  await a.rejects(operator(purpose,async intent=>{
   commands[purpose]=structuredClone(intent);
   const ack=await writer.send(purpose,intent);
   a.equal(ack.status,'committed');throw Error('lost');
  }),e=>/UNCONFIRMED/.test(e.code));
  const result=open().recover(purpose,commands[purpose]);
  a.equal(result.status,'replay');
  a.equal(db.point('sisventas/ventas/sale').costoTotal,purpose==='receipt'?24:14);
 }
 const before=db.load(),reader=open();
 for(const [i,purpose] of ['receipt','annul'].entries()){
  const command=commands[purpose];
  const ack=await writer.send(purpose,command);
  a.equal(ack.decisionRevision,i+1);a.equal(ack.status,'replay');
  a.deepEqual(reader.recover(purpose,command),ack);
  await a.rejects(writer.send(purpose,{...command,orderKey:'different'}),/binding/);
  a.throws(()=>reader.recover(purpose==='receipt'?'annul':'receipt',command),/binding/);
 }
 a.equal(db.count(),2);a.equal(calls,2);a.deepEqual(db.load(),before);
 a.equal(db.point('sv_purchase_receipt_origins/v1/receipt01').reversedBy,'annul01');
 claims.svAccessVersion=2;a.throws(()=>reader.recover('receipt',commands.receipt),/session/);
});
test('second connection wins identical intent once and losing process recovers',async t=>{
 const {open,db,operator}=await setup(t);
 const winner=open();let command,ack;
 const loser=open(async()=>{ack=await winner.send('receipt',command);});
 await operator('receipt',async intent=>{
  command=intent;
  const replay=await loser.send('receipt',intent);
  a.equal(ack.status,'committed');a.equal(replay.status,'replay');return replay;
 });
 a.equal(db.count(),1);a.equal(db.point('sisventas/ventas/sale').costoTotal,24);
});
