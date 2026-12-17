'use strict';
// Técnica de serialización únicamente. Ningún destino comercial se envía a Firebase.
const a=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const host=require('./helpers/ot-fields-native-rules-fixture.cjs');
const {fixture,input}=require('./helpers/client-address-data.cjs');
const {prepare}=require('./helpers/client-address-server-time.cjs');
const pin='a5af4d9ceb8508af9a6869671c7538df428fc08e5975903c81724ea81d2f8d87';
async function run(){
 a.equal(process.argv[2],'--exclusive');
 const runtime=host.prerequisites();
 a.equal(createHash('sha256').update(fs.readFileSync(runtime.rulesBase)).digest('hex'),pin);
 a.deepEqual(runtime.missing,[]);
 const report={pin,technicalOnly:true,commercialWrites:0,closed:false};
 const em=await host.create({runtime:{...runtime,rulesSetupTimeoutMs:120000},exactRules:true});
 try{
  a.equal(new URL(em.base).hostname,'127.0.0.1');a.match(em.ns,/^demo-/);
  a.equal(await em.get(),null);
  const f=await fixture(),api=f.start(),t=api.prepare(input),id=t.id;
  const legacy=await api.confirm(t),image=f.store.image;
  a.deepEqual(f.start().resolve(t),legacy);
  const record='sv_client_address_trial/'+id,receipt='sv_labor_receipts/'+id;
  const keys=t.scope.orders;
  a.deepEqual(keys,['o','other']);
  const batch={sv_labor_guard:null,[record]:image.sv_client_address_trial[id],[receipt]:image.sv_labor_receipts[id]};
  const path=k=>'sv_ot_fields_audit/'+k+'/'+id;
  for(const k of keys)batch[path(k)]=image.sv_ot_fields_audit[k][id];
  const wire=prepare(batch,t);
  const sample={proof:wire[record],anchor:wire[receipt],events:keys.map(k=>wire[path(k)])};
  const times=x=>[x.proof.at,x.anchor.confirmedAt,...x.events.map(e=>e.at)];
  for(const x of times(sample))a.deepEqual(x,{'.sv':'timestamp'});
  // Carga técnica de datos ficticios por el anfitrión local, sin usar un escritor de negocio.
  await em.seed({technical_clock:sample});
  const data=await em.get('technical_clock');
  const anchor=await em.get('technical_clock/anchor');
  a.deepEqual(data.anchor,anchor);a.notEqual(data.anchor,anchor);
  const at=anchor.confirmedAt;
  a.ok(Number.isSafeInteger(at)&&at>0);
  a.deepEqual(times(data),[at,at,at,at]);
  report.nativeMarks=times(data);
  const expected=structuredClone(sample);
  expected.proof.at=expected.anchor.confirmedAt=at;
  for(const e of expected.events)e.at=at;
  a.deepEqual(data,expected);report.onlyTimeChanged=true;
  image.sv_client_address_trial[id]=data.proof;
  image.sv_labor_receipts[id]=data.anchor;
  keys.forEach((k,i)=>{image.sv_ot_fields_audit[k][id]=data.events[i]});
  const resolve=()=>f.start().resolve(t,anchor);
  const before=structuredClone(image);
  const result=resolve();a.equal(result.status,'committed');a.equal(result.record.at,at);
  a.deepEqual(resolve(),result);a.deepEqual(image,before);report.recoveredTwice=true;
  a.throws(()=>f.start().resolve(t),{reason:'receipt'});
  for(const mutate of [
   x=>x.sv_ot_fields_audit.o[id].at++,
   x=>x.sv_ot_fields_audit.other[id].values.dir='Otra',
   x=>x.sv_client_address_trial[id].at={'.sv':'timestamp'},
   x=>x.sv_labor_receipts[id].confirmedAt++,
   x=>x.sv_permisos.admin.indiceRevision++,
   x=>x.sv_chat_roles.u.activo=false
  ]){
   f.store.image=structuredClone(before);mutate(f.store.image);a.throws(resolve,{code:'SV_CLIENT_ADDRESS_TRIAL'});
  }
  report.negatives=7;
  f.store.image=structuredClone(before);
  await a.rejects(f.start().confirm(t),{reason:'receipt'});
  a.deepEqual(f.store.image,before);a.deepEqual(await em.get(),{technical_clock:data});
  report.noReplay=true;report.legacy=true;
 }finally{await em.close();report.closed=true}
 console.log(JSON.stringify(report));
}
run().catch(e=>{console.error(e.code||e.name,e.stack?.split('\n').find(x=>x.includes('native.cjs:'))?.split('native.cjs:').pop());process.exitCode=1});
