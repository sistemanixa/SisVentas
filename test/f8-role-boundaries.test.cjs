'use strict';
const {test}=require('node:test');
const a=require('node:assert/strict');
const {normalizeRtdb}=require('../cotizador/payment-membership-index');
const {open}=require('./helpers/client-shared-tree.cjs');
const F8=require('./helpers/f8-clients-chain.cjs');
const factory=require('./helpers/shared-rtdb-lab.cjs');

function memory(t,onRead=()=>{}){
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-00000000-0000'})){
  const old=process.env[k];process.env[k]=v;
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});
 }
 let state=null,version=0,attempts=0,conflicts=0;
 const reply=status=>Response.json(state,{status,headers:{etag:JSON.stringify(String(version))}});
 const connect=()=>async(url,init)=>{
  a.equal(String(url),String(factory.endpoint()));
  if((init.method||'GET')==='GET'){
   const result=reply(200);onRead(state,conflicts);return result;
  }
  a.equal(init.method,'PUT');attempts++;
  if(new Headers(init.headers).get('if-match')!==JSON.stringify(String(version))){conflicts++;return reply(412);}
  state=normalizeRtdb(JSON.parse(init.body));a.equal(state.revision,++version);
  return reply(200);
 };
 return {ports:[connect(),connect()],image:()=>structuredClone({state,attempts})};
}

test('F8 authority boundaries on an already populated tree',async t=>{
 // Only the receiver context is injectable. All checks, signing and transport remain intact.
 let revoked=false;
 const original=factory.createLab;
 t.mock.method(factory,'createLab',options=>original({...options,current:()=>revoked?
   {...options.current(),svAccessVersion:2}:options.current()}));
 const chain=require('./helpers/f2-chain.cjs');
 await t.test('revision 4: access changes during the read after confirmation',async sub=>{
  let stable;
  const db=memory(sub,(state,conflicts)=>{
   if(state?.revision===4&&conflicts===1&&!stable){stable=db.image();revoked=true;}
  });
  try{
   await a.rejects(chain.run(sub,...db.ports,{setup:F8.setup,final:F8.final}),{reason:'session'});
   a.equal(stable.state.revision,4);
   a.equal(Object.keys(stable.state.archive).length,3);
   a.deepEqual(db.image(),stable);
   a.equal(Object.keys(stable.state.data.sisventas.ordenes).length,1);
  }finally{revoked=false}
 });
 await t.test('revision 8: previously valid group ticket is checked again before dispatch',async sub=>{
  const db=memory(sub);
  async function final({lab,current,keys,saved}){
   a.equal(saved.revision,8);
   const baseline=db.image();
   const session={uid:'u',authUid:'u',sessionId:'f8-demo',accessVersion:1};
   let change=null,dispatches=0,reads=0;
   // Only change a detached profile on re-read, never mutate the sealed lab image.
   const channel={...lab,read:async()=>{
    const snapshot=structuredClone(await lab.read());reads++;
    if(change)change(snapshot.data);
    return snapshot;
   },commit:async packet=>{dispatches++;return lab.commit(packet)}};
   const api=open({kind:'v4-fictional',current,pairs:keys,session:()=>({...session}),lab:channel});
   const ticket=await api.prepareManifestGroup();
   a.equal(ticket.revision,8);a.equal(ticket.actor.role,'admin');
   const cases={
    ...Object.fromEntries(['administrativo','vendedor','tecnico_vendedor','tecnico'].map(role=>[role,d=>{d.sv_chat_roles.u.rol=role}])),
    inactive:d=>{d.sv_chat_roles.u.activo=false},
    revision:d=>{d.sv_permisos.admin.indiceRevision++},
    deleteRevoked:d=>{d.sv_permisos.admin.acciones.clientes.eliminar=false},
    blocked:d=>{d.sv_permisos.admin.bloqueados=['clientes']},
    access:d=>{d.sv_access_resets.u.version++},
    viewing:()=>{session.viewing=true},
    session:()=>{session.sessionId='different'}
   };
   for(const [name,alter] of Object.entries(cases)){
    change=alter;const before=reads;
    await a.rejects(api.confirm(ticket),{code:'ERR_ASSERTION'},name);
    change=null;delete session.viewing;session.sessionId='f8-demo';
    a.equal(reads,before+1,name);a.equal(dispatches,0,name);
    a.equal(await lab.recover(ticket.id),null,name);
    a.deepEqual(db.image(),baseline,name);
   }
   sub.diagnostic(JSON.stringify({revision:8,rejected:Object.keys(cases),dispatches}));
   // A fresh authorization in the original context still works after the refusals.
   const fresh=await api.prepareManifestGroup();
   a.notEqual(fresh.id,ticket.id);
   a.equal((await api.confirm(fresh)).status,'committed');
   a.equal(dispatches,1);
   a.equal(await lab.recover(ticket.id),null);
   const end=await lab.read();
   a.equal(end.revision,9);
   return {revision:end.revision};
  }
  const result=await chain.run(sub,...db.ports,{setup:F8.setup,final});
  a.equal(result.revision,9);a.equal(result.trace.commits,8);
 });
});
