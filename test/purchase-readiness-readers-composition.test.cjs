'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs'),{apply}=require('./helpers/labor-ui-flow.cjs');
const Account=require('../js/core/client-account-reader.v1'),History=require('../js/core/client-history-reader.v1'),Pages=require('../js/core/commercial-pages-reader.v1');
const protocol=require('./helpers/purchase-approved-protocol-fixture.cjs'),Wire=require('../js/core/purchase-approved-wire.v1');
async function fixture(){
 const example=protocol(),backend=await createCoordinatedBackend({ventas:{sale_fixture:example.before}}),reads=[],states=[];
 const context={uid:'u',role:'admin',auth:{uid:'u'},db:{},route:'cuentacorriente',permissionRevision:1,canReadAccounts:true,canReadClients:true,canReadPayments:true,financialHistoryAccess:{ventas:true,pagos:true,presupuestos:true},allowedDomains:['ventas','pagos','presupuestos','ordenes_trabajo','reclamos','tickets','equipos'],online:true,hidden:false,viewing:false};
 const hooks={afterRead:async()=>{}};
 const read=async p=>{reads.push(p);const value=backend.get(p);await hooks.afterRead(p,value);return value;};
 const query=async(p,{after,limit})=>Object.fromEntries(Object.entries(backend.get(p)||{}).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>!after||k>after).slice(0,limit));
 const readiness={beginSource:()=>({ready:()=>states.push('ready'),error:()=>states.push('error'),cancel:()=>states.push('cancel')})};
 const accounts=Account.create({capture:()=>context,read,query,readiness}),history=History.create({capture:()=>context,read,query,readiness});
 const sdk={ref:(_db,p)=>p,orderByKey:()=>({order:true}),startAt:after=>({after}),limitToFirst:limit=>({limit}),query:(p,...args)=>({p,args}),get:async r=>({val:()=>typeof r==='string'?backend.get(r):Object.fromEntries(Object.entries(backend.get(r.p)||{}).sort(([a],[b])=>a.localeCompare(b)).filter(([k])=>!r.args.some(x=>x.after)||k>=r.args.find(x=>x.after).after).slice(0,r.args.find(x=>x.limit).limit))})};
 const pages=Pages.create({sdk,capture:()=>context,readiness});
 const id=Object.keys(backend.get('sv_client_history/v1/accounts/all'))[0];assert.ok(id);
 return {backend,reads,states,accounts,history,pages,id,context,read,query,hooks,invalidate(){const patch=Wire.buildPatch(example.approval);assert.equal(patch['sv_client_accounts_config/ready'],false);assert.equal(patch['sv_commercial_pages_config/ready'],false);apply(backend.state,patch);}};
}
test('cuentas calentadas no devuelven totales/página viejos tras invalidación de compra comercial',async()=>{
 const f=await fixture();assert.equal((await f.accounts.page()).rows.length,1);assert.equal((await f.accounts.totals()).totals.totalCents,12100);f.invalidate();
 await assert.rejects(f.accounts.totals(),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'});await assert.rejects(f.accounts.page(),{code:'SV_CLIENT_ACCOUNTS_INCOMPLETE'});assert.ok(f.states.includes('error'));
});
test('páginas calentadas no reutilizan caché tras ready false de compra comercial',async()=>{
 const f=await fixture();assert.equal((await f.pages.page('sales')).rows.length,1);assert.equal((await f.pages.totals()).totals.sales,1);f.invalidate();
 await assert.rejects(f.pages.page('sales'),/no están preparados/);await assert.rejects(f.pages.totals(),/no están preparados/);assert.ok(f.states.includes('error'));
});
test('historial calentado no publica proyección anterior cuando compra invalida cuentas y páginas',async()=>{
 const f=await fixture(),first=await f.history.page(f.id,'ventas');assert.equal(first.rows.length,1);assert.equal(first.totals.totalCents,12100);f.invalidate();
 assert.equal(f.backend.get('sisventas/ventas/sale_fixture/costoTotal'),24);
 await assert.rejects(f.history.page(f.id,'ventas'),undefined,'rechazar historial sin coordinación vigente, no devolver la proyección anterior');
});
test('historial HTTP real tampoco devuelve página anterior tras invalidación comercial',async()=>{
 const f=await fixture(),API=require('../cotizador/client-history-http-adapter'),Service=require('../js/core/client-history-service-reader.v1');
 const Index=require('../js/core/permission-index');
 apply(f.backend.state,{sv_permisos:Index.build({admin:{bloqueados:[],permitidos:[],acciones:{}}})});
 const Access=require('../cotizador/client-history-access');
 const access=Access.create({auth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'fixture-token');assert.equal(revoked,true);return {uid:'u'};}},db:{ref:p=>({get:async()=>({val:()=>f.backend.get(p)})})},readAsUser:async p=>f.backend.get(p)});
 const api=API.create({enabled:true,access,read:f.read,query:f.query});
 const reader=Service.create({capture:()=>f.context,endpoint:'http://fixture.invalid'+API.PATH,headers:async x=>({...x,authorization:'Bearer fixture-token'}),fetch:async(url,options)=>{
  const response=await api.handle({method:options.method,url,headers:options.headers},JSON.parse(options.body));return new Response(JSON.stringify(response.body),{status:response.statusCode,headers:response.headers});
 }});
 assert.equal((await reader.page(f.id,'ventas')).rows.length,1);f.invalidate();
 await assert.rejects(reader.page(f.id,'ventas'),undefined,'HTTP de historial debe negar una proyección de compra no conciliada');
});
test('historial directo revalida publicación después de la última cobertura pendiente',async()=>{
 const f=await fixture();let coverage=0;
 f.hooks.afterRead=async p=>{if(p==='sv_client_history/v1/coverage/all/ventas'&&++coverage===2){await new Promise(setImmediate);apply(f.backend.state,{'sv_client_history_config/ready':false});}};
 await assert.rejects(f.history.page(f.id,'ventas'),{code:'SV_CLIENT_HISTORY_INCOMPLETE'});
 assert.equal(f.reads.filter(p=>p==='sv_client_history_config').length,2,'mantener las dos lecturas puntuales de configuración');
});
test('consulta HTTP revalida publicación después de reautorizar, no antes del await',async()=>{
 const f=await fixture(),API=require('../cotizador/client-history-http-adapter'),Access=require('../cotizador/client-history-access'),Index=require('../js/core/permission-index');
 apply(f.backend.state,{sv_permisos:Index.build({admin:{bloqueados:[],permitidos:[],acciones:{}}})});let auth=0;
 const access=Access.create({auth:{verifyIdToken:async()=>{if(++auth===2)apply(f.backend.state,{'sv_client_history_config/ready':false});return {uid:'u'};}},db:{ref:p=>({get:async()=>({val:()=>f.backend.get(p)})})},readAsUser:async p=>f.backend.get(p)});
 const api=API.create({enabled:true,access,read:f.read,query:f.query});
 await assert.rejects(api.handle({method:'POST',url:API.PATH,headers:{authorization:'Bearer fixture-token'}},{accountId:f.id,domain:'ventas'}),{code:'SV_CLIENT_HISTORY_QUERY_INCOMPLETE'});
 assert.equal(auth,2);assert.equal(f.reads.filter(p=>p==='sv_client_history_config').length,2,'no ampliar el presupuesto de lecturas de config');
});
for(const path of ['sv_client_accounts_config','sv_commercial_pages_config'])test('historial directo rechaza generación cambiada al cierre: '+path,async()=>{
 const f=await fixture();let coverage=0;
 f.hooks.afterRead=async p=>{if(p==='sv_client_history/v1/coverage/all/ventas'&&++coverage===2){await new Promise(setImmediate);apply(f.backend.state,{[path+'/generation']:'different-publication'});}};
 await assert.rejects(f.history.page(f.id,'ventas'),{code:'SV_CLIENT_HISTORY_INCOMPLETE'});assert.ok(f.states.includes('error'));
});
test('falta de configuración o lectura denegada no habilita historial ni fallback',async()=>{
 const missing=await fixture();apply(missing.backend.state,{sv_client_accounts_config:null});await assert.rejects(missing.history.page(missing.id,'ventas'),{code:'SV_CLIENT_HISTORY_INCOMPLETE'});
 const denied=await fixture();denied.hooks.afterRead=async p=>{if(p==='sv_commercial_pages_config')throw Object.assign(Error('Synthetic permission denial'),{code:'PERMISSION_DENIED'});};
 await assert.rejects(denied.history.page(denied.id,'ventas'),{code:'PERMISSION_DENIED'});assert.equal(denied.backend.commits.length,0);assert.ok(denied.reads.every(p=>!p.startsWith('sisventas/')));
});
