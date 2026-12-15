'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixture,until}=require('./helpers/v4-sale-advance.fixture.cjs');
for(const change of ['database','uid'])test('V4-58 venta real no consume ACK recuperado tras cambio '+change+' durante JSON',async t=>{
 const f=await fixture(),original=f.host(),physical=f.backend.get('sisventas/inventario_operativo'),historical=f.backend.get('sisventas/ventas/historic'),commissions=f.backend.get('sisventas/comisiones');
 f.lose('/laboral/escritura');const sending=original.root.fbGuardarVenta(f.sale()),ended=sending.catch(e=>e);
 const attempt=await until(original.root,()=>original.root.SVLaborWriteRecovery.state());original.root.SVLaborWriteRecovery.clear();await ended;
 assert.equal(f.backend.commits.length,1);const persistent=[...f.storage],h=f.host(),root=h.root,api=root.SVLaborWriteRecovery;assert.equal(api.restore().id,attempt.id);
 const originalFetch=root.fetch;let release,entered;const paused=new Promise(r=>release=r),atJSON=new Promise(r=>entered=r);t.after(()=>release());
 root.fetch=async(...args)=>{const response=await originalFetch(...args);return{...response,json:async()=>{const data=await response.json();assert.equal(data.status,'confirmed');entered();await paused;return data;}};};
 const checking=api.check(attempt.id),outcome=checking.catch(e=>e);await atJSON;
 const oldURL=root.fbApp.options.databaseURL,oldUser=root.fbAuth.currentUser,oldUid=root.currentUserUid;
 if(change==='database')root.fbApp.options.databaseURL='https://other-synthetic.invalid';else{root.currentUserUid='foreign';root.fbAuth.currentUser={uid:'foreign'};}
 release();const error=await outcome;assert.equal(error.code,'SV_LABOR_SESSION');assert.deepEqual([...f.storage],persistent);assert.equal(f.backend.commits.length,1);
 root.fetch=originalFetch;root.fbApp.options.databaseURL=oldURL;root.currentUserUid=oldUid;root.fbAuth.currentUser=oldUser;
 const restored=f.host(),recovery=restored.root.SVLaborWriteRecovery;assert.equal(recovery.restore().id,attempt.id);assert.equal((await recovery.check(attempt.id)).status,'confirmed');
 await restored.root.fbGuardarVenta(f.sale());assert.equal(f.storage.size,0);assert.equal(f.backend.commits.length,1);assert.equal(f.calls.filter(c=>c.url.endsWith('/laboral/escritura')).length,1);
 assert.equal(Object.keys(f.backend.get('sisventas/ventas')).length,2);assert.equal(Object.keys(f.backend.get('sisventas/pagos')).length,0);
 assert.deepEqual(f.backend.get('sisventas/inventario_operativo'),physical);assert.deepEqual(f.backend.get('sisventas/ventas/historic'),historical);assert.deepEqual(f.backend.get('sisventas/comisiones'),commissions);
});
