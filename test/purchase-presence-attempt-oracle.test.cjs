'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),classify=require('./helpers/purchase-presence-attempt-oracle.cjs');
function fixture(){
 const path='sv_chat_presencia/u/cx2_abc123_ab12cd34_xyz123_cd34ef56_1',ref={path,key:path.split('/').at(-1)};
 const args=[ref,{uid:'u',nombre:'Persona ficticia A',rol:'admin',online:true,ultimaConexion:102}];
 return {registrations:[{path,uid:'u',role:'admin',sessionId:'abc123_ab12cd34',at:100}],attempts:[{method:'set',args,uid:'u',authUid:'u',at:103},{method:'remove',args:[ref],uid:'',authUid:'u',at:104}],writes:[args,[ref]]};
}
test('only exact registered self-presence attempts are classified, without enabling transport',()=>{assert.deepEqual(classify(fixture()),{presenceAttempts:2,presenceSets:1,presenceRemoves:1,businessWrites:0});});
for(const [name,change]of [
 ['business path',f=>{f.attempts[0].args[0].path='sisventas/ordenes/x';}],
 ['other UID',f=>{f.registrations[0].uid='v';}],
 ['other Auth',f=>{f.attempts[0].authUid='v';}],
 ['unregistered connection',f=>{f.registrations=[];}],
 ['wrong protocol path',f=>{f.registrations[0].path='sv_chat_presencia/u/legacy';}],
 ['wrong reference key',f=>{f.attempts[0].args[0].key='other';}],
 ['extra financial field',f=>{f.attempts[0].args[1].monto=1;}],
 ['wrong role',f=>{f.attempts[0].args[1].rol='tecnico';}],
 ['wrong name',f=>{f.attempts[0].args[1].nombre='Another fixture';}],
 ['invalid timestamp',f=>{f.attempts[0].args[1].ultimaConexion=99;}],
 ['not online',f=>{f.attempts[0].args[1].online=false;}],
 ['unknown method',f=>{f.attempts[0].method='update';}],
 ['unaccounted write',f=>{f.writes.push([{path:'sisventas/gastos/x'},{}]);}],
 ['duplicate attempt',f=>{f.attempts.push(f.attempts[0]);f.writes.push(f.writes[0]);}],
 ['cleanup without set',f=>{f.attempts.shift();f.writes.shift();}],
])test('rejects '+name,()=>{const f=fixture();change(f);assert.throws(()=>classify(f));});
