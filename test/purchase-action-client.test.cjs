'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const create=require('../js/core/purchase-approved-writes');
const policy=require('../js/core/purchase-action-policy.v1');
const commercial=require('../js/core/purchase-commercial');
test('Verificar usa sólo el descriptor propio y el permiso de la acción original',()=>{
 const entry={kind:'receipt',operationId:'original1',input:{orderKey:'x'},phase:'committing'};
 const values=new Map([['sv:purchase:commercial:v2:'+encodeURIComponent('https://fixture.invalid')+':user',JSON.stringify(entry)]]);
 const permissions={indiceVersion:2,indiceRevision:2,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true,recuperarOperacion:false}}};
 const app={options:{databaseURL:'https://fixture.invalid/'}};const root={fbApp:app,fbDB:{app},currentUserUid:'user',currentRole:'tecnico',fbAuth:{currentUser:{uid:'user'}},
  PERMISOS_ROLES:{tecnico:permissions},sessionStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}};
 const api=commercial.create(root);
 assert.equal(api.canResolvePending(),false);
 api.install({get(){assert.fail('Consulta al habilitar botón');},ref(){assert.fail('Construcción de lectura');},update(){assert.fail('Escritura');},onValue(){assert.fail('Suscripción');}});
 assert.equal(api.hasPending(),true);
 assert.equal(api.canResolvePending(),true);
 permissions.acciones.ordenes.registrarRecepcion=false;
 assert.equal(api.canResolvePending(),false);
 assert.equal(api.hasPending(),true);
 permissions.acciones.ordenes.registrarRecepcion=true;
 root._impersonacionOriginal={};
 assert.equal(api.canResolvePending(),false);
 delete root._impersonacionOriginal;
 root.fbAuth.currentUser={uid:'different'};
 assert.equal(api.canResolvePending(),false);
});
function fixture(){
 const writes=[],listeners=new Map(),owned=new Map();
 const actor={uid:'user',role:'tecnico',permissionRevision:2,authorityRevision:'session',permissions:{indiceVersion:2,indiceModulos:{ordenes:true},acciones:{ordenes:{registrarRecepcion:true,recuperarOperacion:true}}}};
 const sdk={ref:(_db,path)=>path,update:async(_ref,patch)=>{writes.push(patch);},onValue:(path,callback)=>{listeners.set(path,callback);return()=>listeners.delete(path);}};
 const api=create({sdk,session:()=>actor,descriptor:{get:uid=>owned.get(uid),set:(uid,value)=>owned.set(uid,value),remove:uid=>owned.delete(uid)},
   makeId:()=> 'operation1',allowed:(current,kind,input,original)=>policy.allowed({role:current.role,permissions:current.permissions,kind,input,original})});
 return {api,writes,listeners,owned,actor};
}
test('una acción denegada no genera solicitud y recuperar no elude la acción original',async()=>{
 const f=fixture();
 await assert.rejects(f.api.execute({kind:'edit-order',input:{orderKey:'x'}}),{code:'SV_PURCHASE_DENIED'});
 f.owned.set('user',{kind:'edit-order',operationId:'original1',input:{orderKey:'x'},phase:'committing'});
 await assert.rejects(f.api.resolvePending(),{code:'SV_PURCHASE_DENIED'});
 assert.equal(f.writes.length,0);assert.equal(f.owned.get('user').operationId,'original1');
});
test('una revocación al recibir aprobación conserva la solicitud y evita el patch',async()=>{
 const f=fixture(),pending=f.api.execute({kind:'receipt',input:{orderKey:'x'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.writes.length,1);
 const request=f.writes[0]['sv_purchase_requests/operation1'];
 assert.equal(request.role,'tecnico');assert.equal(Object.hasOwn(request,'permissions'),false);
 f.listeners.get('sv_purchase_approvals/operation1')({val:()=>({schema:2,operationId:'operation1',actorUid:'user'})});
 f.actor.permissions.acciones.ordenes.registrarRecepcion=false;
 await assert.rejects(pending,{code:'SV_PURCHASE_SESSION'});
 assert.equal(f.writes.length,1);assert.equal(f.owned.get('user').phase,'request');assert.equal(f.listeners.size,0);
});
