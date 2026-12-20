'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {review,prefixes}=require('../scripts/lib/v4-drain-review.cjs');
function fixture(){
  const expected={database:'demo',cutId:'cut',generation:'g1',fence:'f1',revision:3,purchaseIds:[],clients:['old','new']};
  const state={...structuredClone(expected),purchases:[],ingressClosed:true,ready:false,expiryEnforced:true,writersExcluded:true,legacyRetired:true,recoveryAvailable:true,
    backupVerified:true,eventsCovered:true,approvalsSettled:true,projectionsCurrent:true,
    originsConsistent:true,permissionsCurrent:true,pending:0,active:0,unresolved:0,inFlight:0,unapplied:0,unprojected:0,
    now:100,expiresAt:150};
  const store=()=>({keys:[],get length(){return this.keys.length},key(i){return this.keys[i]}});
  const clients=new Map(expected.clients.map(id=>[id,{observable:true,memoryPending:0,sessionStorage:store(),localStorage:store()}]));
  const old=clients.get('old'),fresh=clients.get('new');
  let reads=0;
  return {old,fresh,clients,state,expected,run:change=>review({expected,clients,authority(){
    if(++reads===2)change?.();
    return state;
  }})};
}
test('sólo habilita revisión, no autorización, aunque no haya pendientes',async()=>{
  const f=fixture();
  f.old.sessionStorage.keys.push('sv:commercial-draft:v1:test','sisventas_version_previa');
  a.deepEqual(await f.run(),{status:'review-only',reasons:[]});
});
for(const [family,prefix] of Object.entries(prefixes)){
  test('veta presencia sin leer contenido ni exponer identidad · '+family,async()=>{
    const f=fixture(),store=family==='count'?f.old.localStorage:f.old.sessionStorage;
    const key=family==='labor'?prefix:prefix+'privado';
    store.keys.push(key);
    a.deepEqual(await f.run(),{status:'blocked',reasons:[family]});
    a.deepEqual(store.keys,[key]);
  });
}
for(const key of ['sv:purchase:commercial:v2:demo:u','sv:purchase:exterior-direct:v2:demo:u','sisventas:labor-write-attempts:v1:demo']){
  test('incluye referencia con base · '+key,async()=>{
    const f=fixture();f.fresh.sessionStorage.keys.push(key);
    a.equal((await f.run()).status,'blocked');
  });
}
for(const key of Object.keys(fixture().state).filter(key=>key!=='purchaseIds')){
  test('dato desconocido en segundo corte · '+key,async()=>{
    const f=fixture();
    a.equal((await f.run(()=>delete f.state[key])).status,'blocked');
  });
}
for(const [name,change] of Object.entries({
  base:f=>f.state.database='otro',revision:f=>f.state.revision++,fence:f=>f.state.fence='otro',
  expiry:f=>f.state.now=150,clock:f=>f.state.now--,lease:f=>f.state.expiresAt++,
  incomplete:f=>f.clients.delete('old'),unobservable:f=>f.old.observable=false,
  memory:f=>f.old.memoryPending++,permission:f=>f.state.permissionsCurrent=false,
  pending:f=>f.state.pending++,unapplied:f=>f.state.unapplied++,legacy:f=>f.state.legacyRetired=false,
  newKey:f=>f.old.sessionStorage.keys.push('sv:purchase:commercial:privado'),
  storage:f=>f.old.localStorage=null,roster:f=>f.state.clients.reverse(),
  denied:()=>{throw Error('privado')}
})){
  test('se interrumpe ante cambio · '+name,async()=>{
    const f=fixture(),result=await f.run(()=>change(f));
    a.equal(result.status,'blocked');
    a.ok(!JSON.stringify(result).includes('privado'));
  });
}
function operations(f){
  const id='purchase01',actor='actor01',identity={actorUid:actor,operationId:id};
  f.expected.purchaseIds=[id];
  const row={id,actor,kind:'original',verified:true,pending:null,active:null,
    approval:{schema:2,...identity,createdAt:10,expiresAt:100},
    receipt:{schema:1,...identity,approvalId:id,committed:true},
    projection:{...identity,complete:true,indicesCurrent:true}};
  f.state.purchases=[row];
  return row;
}
function negative(f){
  const row=operations(f);
  row.receipt.committed=false;row.receipt.rejected=true;row.projection=null;
  const id='resolve01';
  f.expected.purchaseIds.push(id);
  f.state.purchases.push({...row,id,kind:'resolve',target:row.id,receipt:null,
    approval:{...row.approval,schema:1,operationId:id,status:'resolved',targetOperationId:row.id,committed:false}});
  return row;
}
test('OC · compromiso proyectado, rechazo directo y verificación negativa conservan la frontera',async()=>{
  for(const make of [operations,negative,f=>{
    const r=operations(f);r.approval.status='rejected';r.approval.schema=1;r.receipt=r.projection=null;
  }]){
    const f=fixture();make(f);a.equal((await f.run()).status,'review-only');
  }
});
for(const [name,change] of Object.entries({
  missing:(r,f)=>f.state.purchases.pop(),active:r=>r.active=r.id,pending:r=>r.pending=true,
  issuedOnly:r=>{r.receipt=r.projection=null},late:r=>r.approval.expiresAt++,
  wrongActor:r=>r.receipt.actorUid='other',otherProjection:r=>r.projection.operationId='other',
  stale:r=>r.projection.indicesCurrent=false,negativePending:r=>r.pending=true,
  negativeMismatch:(r,f)=>f.state.purchases[1].approval.committed=true,
  reopened:(r,f)=>f.state.ready=true,changed:(r,f)=>{r.actor=r.receipt.actorUid=r.approval.actorUid=r.projection.actorUid='other'}
})){
  test('OC · contadores en cero no bastan · '+name,async()=>{
    const f=fixture(),row=name.startsWith('negative')?negative(f):operations(f);
    a.equal((await f.run(()=>change(row,f))).status,'blocked');
  });
}
