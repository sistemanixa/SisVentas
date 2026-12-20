'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {review,prefixes}=require('../scripts/lib/v4-drain-review.cjs');
function fixture(){
  const expected={database:'demo',cutId:'cut',generation:'g1',fence:'f1',revision:3,clients:['old','new']};
  const state={...structuredClone(expected),writersExcluded:true,legacyRetired:true,recoveryAvailable:true,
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
for(const key of Object.keys(fixture().state)){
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
