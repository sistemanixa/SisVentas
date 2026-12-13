'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./helpers/purchase-receipt-interleave.cjs');
const Accounts=require('../js/core/client-account-reader.v1'),History=require('../js/core/client-history-reader.v1'),Pages=require('../js/core/commercial-pages-reader.v1'),Canonical=require('../cotizador/client-history-model');
function readers(get){
 const context={uid:'u',role:'admin',auth:{uid:'u'},db:{},route:'historialcliente',permissionRevision:1,canReadClients:true,canReadAccounts:true,canReadPayments:true,allowedDomains:Canonical.domains.slice(),financialHistoryAccess:{ventas:true,pagos:true,presupuestos:true},hidden:false,online:true,viewing:false};
 const read=async p=>get(p),query=async(p,{after,limit})=>Object.fromEntries(Object.entries(get(p)||{}).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>!after||k>after).slice(0,limit));
 const sdk={ref:(_db,p)=>p,query:(p,...args)=>({p,args}),orderByKey:()=>({}),startAt:after=>({after}),limitToFirst:limit=>({limit}),get:async r=>({val:()=>typeof r==='string'?get(r):Object.fromEntries(Object.entries(get(r.p)||{}).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>!r.args.some(x=>x.after)||k>=r.args.find(x=>x.after).after).slice(0,r.args.find(x=>x.limit).limit))})};
 return {accounts:Accounts.create({capture:()=>context,read,query}),history:History.create({capture:()=>context,read,query}),pages:Pages.create({sdk,capture:()=>context})};
}
test('lectores calentados se retiran durante recepción y recuperan sólo después del proyector canónico',{timeout:8000},async t=>{
 const f=await create({history:true,cleanStock:true,failProjection:true});t.after(()=>f.close());const r=readers(f.get),id=Object.keys(f.get('sv_client_history/v1/accounts/all'))[0];
 const initial={accounts:await r.accounts.page(),history:await r.history.page(id,'ventas'),pages:await r.pages.page('sales')};
 assert.equal(initial.accounts.rows.length,1);assert.equal(initial.history.rows.length,1);assert.equal(initial.pages.rows.length,1);
 const done=f.receive().catch(e=>e);await Promise.race([f.reached,done.then(error=>{throw error;})]);
 assert.equal(f.get('sv_client_accounts_config/ready'),false);assert.equal(f.get('sv_commercial_pages_config/ready'),false);
 await assert.rejects(r.accounts.page(),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'});await assert.rejects(r.history.page(id,'ventas'),{code:'SV_CLIENT_HISTORY_INCOMPLETE'});await assert.rejects(r.pages.page('sales'),/no están preparados/);
 await assert.rejects(f.project());const recovered=await require('../cotizador/purchase-receipt-projection-recovery-v4').create({...f.runtime,enabled:true}).recover();assert.equal(recovered.status,'projected');assert.equal((await done).operationId,f.operationId);
 const after={accounts:await r.accounts.page(),history:await r.history.page(id,'ventas'),pages:await r.pages.page('sales')};
 assert.equal(after.accounts.generation,initial.accounts.generation);assert.ok(after.accounts.revision>initial.accounts.revision);assert.equal(after.pages.generation,initial.pages.generation);assert.ok(after.pages.revision>initial.pages.revision);
 assert.equal(after.history.generation,initial.history.generation);assert.equal(after.history.revision,initial.history.revision);assert.deepEqual(after.history,initial.history,'cost-only mantiene el historial público idéntico, validado antes de abrir');
 const rebuilt=await Canonical.prepare({records:Object.fromEntries(Canonical.domains.map(d=>[d,f.get('sisventas/'+d)||{}])),customers:{clients:f.get('sisventas/clientes'),structures:{},index:{}},owner:()=> 'u',generation:initial.history.generation});
 for(const [p,v]of Object.entries(rebuilt.patch))assert.deepEqual(f.get(p),require('../cotizador/sale-financial-dependencies-model').normalizeRtdb(v),p);
 assert.equal(f.get('sisventas/inventario_operativo/P/general'),11);assert.equal(f.get('sisventas/inventario_operativo/P/stockFlowRevision'),4);const writes=f.sdkWrites.length;
 assert.equal((await require('../cotizador/purchase-receipt-projection-recovery-v4').create({...f.runtime,enabled:true}).recover()).status,'idle');assert.equal(f.sdkWrites.length,writes);
});
