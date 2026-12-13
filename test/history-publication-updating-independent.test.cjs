'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
async function fixture(){
 const f=require('./history-publication-dom.fixture.cjs').fixture(false),r=f.root,watches=[],values={sv_commercial_pages_config:{schema:1,ready:true,generation:'pages'},sv_client_accounts_config:{schema:1,ready:true,generation:'accounts'}};
 r.SV_CLIENT_HISTORY_ROLLOUT.enabled=true;r.PERMISOS_ROLES=require('../js/core/permission-index').build({administrativo:{}});r.SVPurchaseProjectionAvailability=require('../js/core/purchase-projection-availability.v1');r.fbRef=(_db,p)=>p;
 r.fbOnValue=(p,next,error)=>{const w={p,next,error,active:true};watches.push(w);queueMicrotask(()=>{if(w.active)next({val:()=>structuredClone(values[p])});});return()=>w.active=false;};
 const host=require('../js/modules/client-history-host.v1').install(r,{reader:f.reader,getAllowedDomains:()=>['ventas'],resolveClient:async()=>({accountId:'a'.repeat(64),identity:{label:'Cliente ficticio'},contact:{},addresses:[]})});
 const emit=p=>{for(const w of [...watches])if(w.active&&w.p===p)w.next({val:()=>structuredClone(values[p])});};
 async function settle(check){for(let i=0;i<30;i++){if(check())return;await new Promise(setImmediate);}assert.ok(check(),'expected history DOM transition');}
 return {...f,host,watches,values,emit,settle,body:()=>f.elements.get('hc-ventas-body'),total:()=>f.elements.get('hc-total').textContent,recover(){f.changeSource();values.sv_commercial_pages_config.ready=true;values.sv_client_accounts_config.ready=true;emit('sv_commercial_pages_config');emit('sv_client_accounts_config');}};
}
test('Historial con filas previas se vacía sin await por cambio de otro usuario y sólo vuelve con lectura fresca',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());await f.host.open('c');await f.settle(()=>f.body().children.length===50);assert.match(f.body().textContent,/Registro <ficticio>/);
 f.values.sv_client_accounts_config.ready=false;f.emit('sv_client_accounts_config');assert.equal(f.total(),'—');assert.match(f.body().textContent,/Actualizando/);assert.doesNotMatch(f.body().textContent,/Registro <ficticio>/);
 const calls=f.calls.length;for(let i=0;i<3;i++)await new Promise(setImmediate);assert.equal(f.calls.length,calls,'sin sondeo ni consulta mientras está pendiente');f.recover();await f.settle(()=>f.body().textContent.includes('Registro actualizado'));assert.equal(f.calls.length,calls+1);
});
test('respuesta de Historial en vuelo y sesión retirada no recuperan datos anteriores',async t=>{
 const f=await fixture();t.after(()=>f.host.dispose());await f.host.open('c');await f.settle(()=>f.body().children.length===50);const release=f.hold();t.after(release);const old=f.host.refresh();await new Promise(setImmediate);
 f.values.sv_commercial_pages_config.ready=false;f.emit('sv_commercial_pages_config');assert.match(f.body().textContent,/Actualizando/);release();await old;assert.match(f.body().textContent,/Actualizando/);
 f.root.currentUserUid='other';f.root.fbAuth.currentUser={uid:'other'};f.root.document.dispatchEvent(new Event('sisventas:session-changed'));f.recover();await new Promise(setImmediate);assert.doesNotMatch(f.body().textContent,/Registro/);assert.equal(f.watches.filter(w=>w.active).length,0);
});
