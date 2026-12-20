'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {fixture}=require('./helpers/f2-point-fixture.cjs');
const Store=require('../cotizador/purchase-receipt-sqlite-v4');
const {digest}=require('../cotizador/labor-guard');
const Command=require('./helpers/oc-point-command.cjs');

// Capture the genuine operator intent at the handoff, before a writer exists.
async function setup(t,purpose){
 const x=await fixture(t,{setup:require('./helpers/f8-clients-chain.cjs').setup});
 if(purpose==='annul')await x.receive();
 let input,opts;
 const spy=t.mock.method(Command,'open',o=>{
  opts=o;
  return {async send(kind,intent){a.equal(kind,purpose);input=structuredClone(intent);throw Error('capture');},close(){}};
 });
 try{await a.rejects(purpose==='receipt'?x.receive():x.annul());}finally{spy.mock.restore();}
 a.equal(input.operationId,purpose+'01');
 return {x,input,opts};
}
for(const purpose of ['receipt','annul']){
 for(const stage of ['prepare','signed','insert'])test('point session '+purpose+' '+stage,async t=>{
  const {x,input,opts}=await setup(t,purpose);
  let session='first',hit=false;
  const rotate=()=>{hit=true;session='second';};
  const port=Command.open({...opts,currentSession:()=>session,
   beforeApply(){if(stage==='signed')rotate();},
   storeFactory(file,base){
    const db=Store.open(file,base);
    return {...db,snapshot(){
     const v=db.snapshot();
     return {...v,read(p){const result=v.read(p);if(stage==='prepare'&&p==='sisventas/config/stockFlow')rotate();return result;}};
    },atomic:fn=>db.atomic(tx=>fn({...tx,insert(row){tx.insert(row);if(stage==='insert')rotate();}}))};
   }});
  try{
   const before=digest(x.db.load()),count=x.db.count();
   await a.rejects(port.send(purpose,input),/^Error: session$/);
   a.ok(hit);a.equal(x.db.count(),count);a.equal(x.db.one(input.operationId),null);
   a.equal(digest(x.db.load()),before);
   session='first';a.throws(()=>port.recover(purpose,input),/session/);
  }finally{port.close();}
 });
 test('point session '+purpose+' recovery before and after receipt read',async t=>{
  const {x,input,opts}=await setup(t,purpose);
  let session='generation-A',reads=0,rotate=false;
  const open=()=>Command.open({...opts,currentSession:()=>session,storeFactory(file,base){
   const db=Store.open(file,base);
   return {...db,snapshot(){
    const v=db.snapshot();
    return {...v,read(p){
     const value=v.read(p);
     if(p.startsWith('sv_labor_receipts/')){reads++;if(rotate)session='generation-C';}
     return value;
    }};
   }};
  }});
  const p=open();
  let ack,count,before;
  try{
   ack=await p.send(purpose,input);
   count=x.db.count();before=digest(x.db.load());
   a.equal(ack.status,'committed');a.ok(!JSON.stringify(x.db.load()).includes(session));
   reads=0;session='generation-B';
   a.throws(()=>p.recover(purpose,input),/session/);a.equal(reads,0);
  }finally{p.close();}
  const q=open();
  try{rotate=true;a.throws(()=>q.recover(purpose,input),/session/);a.equal(reads,1);}finally{q.close();}
  rotate=false;
  for(const fresh of [open(),Command.open(opts)]){
   try{a.deepEqual(fresh.recover(purpose,input),{...ack,status:'replay'});}finally{fresh.close();}
  }
  a.equal(x.db.count(),count);a.equal(digest(x.db.load()),before);
 });
}
test('invalid session provider fails before storage opens',()=>{
 for(const currentSession of [null,()=>null,()=>'',()=>({}),()=>{throw Error('private');}]){
  a.throws(()=>Command.open({currentSession,current:a.fail}),/^Error: session$/);
 }
});
