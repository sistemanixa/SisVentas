'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('../js/core/guarded-writes.js'),'utf8');
function setup(){
  const writes=[];
  const window={
    fbDB:{},fbAuth:{currentUser:{uid:'A'}},currentUserUid:'A',currentRole:'admin',
    PERMISOS_ROLES:{admin:{indiceRevision:7}},_svOperacionesSesionEpoch:1,
    fbRef:(db,path)=>path,fbGet:async()=>{},
    async fbRunTransaction(path,run,opts){
      assert.equal(opts.applyLocally,false);
      const result=run({amount:1,note:'Editada por otra persona'});
      if(!result)return {committed:false};
      writes.push(path);
      return {committed:true,snapshot:{val:()=>result}};
    }
  };
  vm.runInNewContext(source,{window,structuredClone});
  return {w:window,api:window.SVGuardedWrites,writes};
}
const base={amount:1,note:'Anterior'};
for(const [name,change] of Object.entries({
  uid:w=>w.currentUserUid='B',identity:w=>w.fbAuth.currentUser={uid:'A'},
  role:w=>w.currentRole='other',database:w=>w.fbDB={},
  permissions:w=>w.PERMISOS_ROLES.admin.indiceRevision++,
  epoch:w=>w._svOperacionesSesionEpoch++,impersonation:w=>w._impersonacionOriginal={}
}))test('Guardado interrumpido durante lectura por '+name,async()=>{
  const {api,w,writes}=setup();
  const p=api.save('a',base,{amount:2});
  change(w);
  await assert.rejects(p,{code:'SV_SESSION_CHANGED'});
  assert.equal(writes.length,0);
});
test('Un envío por registro, otro registro puede guardarse y el borrador queda aislado',async()=>{
  const {api,writes}=setup();
  const draft={amount:2,items:[{qty:1}]};
  const first=api.save('/a/',base,draft);
  const duplicate=api.save('a',base,draft);
  const second=api.save('b',base,draft);
  draft.items[0].qty=999;
  await assert.rejects(duplicate,{code:'SV_SAVE_PENDING'});
  const result=await first;
  await second;
  assert.equal(result.items[0].qty,1);
  assert.equal(result.note,'Editada por otra persona');
  assert.deepEqual(writes,['/a/','b']);
});
test('El SDK vuelve a ejecutar el cálculo tras cambio de sesión y se detiene',async()=>{
  const {api,w}=setup();
  w.fbRunTransaction=async(path,apply)=>{
    assert.equal(apply(base).amount,2);
    w._svOperacionesSesionEpoch++;
    assert.equal(apply(base),undefined);
    return {committed:false};
  };
  await assert.rejects(api.save('a',base,{amount:2}),{code:'SV_SESSION_CHANGED'});
});
test('Respuesta perdida tras envío no dispara un segundo envío',async()=>{
  const {api,w}=setup();
  let calls=0;
  w.fbRunTransaction=async()=>{calls++;throw Error('disconnect');};
  await assert.rejects(api.save('a',base,{amount:2}),/disconnect/);
  assert.equal(calls,1);
});
test('Una condición que cambió deja intacto el original',async()=>{
  const {api,writes}=setup();
  await assert.rejects(api.conditionalUpdate('a',v=>v.note===base.note,{amount:2}),{code:'SV_CONFLICT'});
  assert.equal(writes.length,0);
});
test('Agenda independiente crea sin pisar y borra sólo la base vigente',async()=>{
  const {w,api}=setup();
  const path='sisventas/agenda/E1';
  let value=null,count=0;
  w.fbRunTransaction=async(ref,apply)=>{
    assert.equal(ref,path);
    const after=apply(value);
    if(after===undefined)return {committed:false};
    count++;
    value=after;
    return {committed:true};
  };
  const record={fbKey:'E1',title:'A'};
  assert.equal((await api.createRecord(path,record,old=>old===null)).committed,true);
  assert.equal(value.title,'A');
  assert.equal(value.fbKey,undefined);
  await assert.rejects(api.createRecord(path,record,()=>true),{code:'SV_CONFLICT'});
  value.title='B';
  await assert.rejects(api.removeRecord(path,record,()=>true),{code:'SV_CONFLICT'});
  const updated={...record,title:'B'};
  await assert.rejects(api.removeRecord(path,updated,()=>false),{code:'SV_DENIED'});
  await assert.rejects(api.removeRecord('sisventas/agenda',updated,()=>true));
  await assert.rejects(api.removeRecord('sisventas/agenda/E2',updated,()=>true));
  assert.equal(count,1);
  await api.removeRecord(path,updated,row=>row.title==='B');
  assert.equal(value,null);
  assert.equal(count,2);
});

test('Un intento retirado no bloquea la sesión nueva ni libera su guardado pendiente',async()=>{
  const {api,w,writes}=setup();
  const release=[];
  w.fbGet=()=>new Promise(resolve=>release.push(resolve));
  const old=api.save('a',base,{amount:2});
  w.fbAuth.currentUser={uid:'A'};
  const fresh=api.save('a',base,{amount:3});
  assert.equal(release.length,2);
  release[0]();
  await assert.rejects(old,{code:'SV_SESSION_CHANGED'});
  await assert.rejects(api.save('/a/',base,{amount:4}),{code:'SV_SAVE_PENDING'});
  release[1]();
  assert.equal((await fresh).amount,3);
  assert.deepEqual(writes,['a']);
});
