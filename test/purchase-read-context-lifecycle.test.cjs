'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=process.env.SV_PURCHASE_AUDIT_ROOT||path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'js/modules/purchase-orders.js'),'utf8');
const Model=require(path.join(root,'js/core/operational-read-model.js'));
const Commercial=require(path.join(root,'js/core/purchase-commercial.js'));
function fixture(options={}){
 const events=new EventTarget(),watches=[],readiness=[],timers=[],storage=new Map([['sv:purchase:commercial:fixture','durable-fixture-id']]);
 const document={addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),getElementById:()=>null,querySelectorAll:()=>[]};
 const sdk={ref:(_db,p)=>p,onValue:(p,next,error)=>{const w={p,next,error,active:true,stopCalls:0};watches.push(w);options.onSubscribe?.(w,window);return()=>{w.stopCalls++;w.active=false;};},get:()=>assert.fail('unexpected point GET'),update:()=>assert.fail('business write forbidden')};
 const window={document,currentUserUid:'fixture',currentRole:'admin',fbAuth:{currentUser:{uid:'fixture'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,SVOperationalReadModel:Model,svPuedeLeerDominio:()=>true,permisoModulo:()=>true,crypto:crypto.webcrypto,sessionStorage:{getItem:key=>storage.get(key)??null,setItem:()=>assert.fail('no storage writes'),removeItem:()=>assert.fail('no storage writes')},fbRef:sdk.ref,fbOnValue:sdk.onValue,SVDataReadiness:{beginSource:(domain)=>{const entry={domain,status:'pending'};readiness.push(entry);return Object.fromEntries(['ready','error','cancel'].map(status=>[status,()=>{entry.status=status;}]));}}};
 window.fbApp={options:{databaseURL:'https://purchase-fixture.invalid/'}};window.fbDB.app=window.fbApp;const commercial=Commercial.create(window);commercial.install(sdk);window.SVPurchaseCommercial=commercial;
 vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, 'window.__projectionAudit=watchMaterialProjection;})();'),{window,document,console,structuredClone,URL,Date,Map,Set,setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},setInterval:()=>assert.fail('polling forbidden')});
 const app=window.SisVentasCompras;
 const projection=window.__projectionAudit;
 const emit=(p,value)=>{const w=watches.findLast(w=>w.p===p&&w.active);assert(w,'missing '+p);w.next({val:()=>value});};
 return {window,document,sdk,watches,readiness,timers,app,commercial,projection,emit,storage};
}
function index(domain,rows={}){return {_svCoverage:{ready:true,schema:1,baselineCount:Object.keys(rows).length,sourceHash:'a'.repeat(64)},...Object.fromEntries(Object.entries(rows).map(([key,row])=>[key,Model.summary(domain,row)]))};}
test('complete controller starts exactly three summary listeners plus global point, dedupes, has no idle polling and clears on session end',async()=>{
 const f=fixture();f.app.start();f.app.start();
 assert.deepEqual(f.watches.map(w=>w.p),['sv_purchase_commercial_active',...Model.domains.map(d=>Model.index+'/'+d)]);
 f.emit('sv_purchase_commercial_active',null);for(const domain of Model.domains)f.emit(Model.index+'/'+domain,index(domain));
 assert.equal(f.readiness.every(s=>s.status==='ready'),true);const count=f.watches.length;
 await new Promise(resolve=>setTimeout(resolve,40));assert.equal(f.watches.length,count);assert.equal(f.timers.length,0);
 f.document.dispatchEvent(new Event('sisventas:session-ended'));assert.equal(f.watches.filter(w=>w.active).length,0);assert.equal(f.app.state.started,false);
 const late=f.watches.find(w=>w.p===Model.index+'/ordenes');late.next({val:()=>assert.fail('late source must not be inspected')});
 f.app.start();assert.equal(f.watches.filter(w=>w.active).length,4,'same UID reentry obtains fresh sources');
 f.app.reset();
});
test('incomplete coverage does not publish a loaded summary and retry cancels old readiness',()=>{
 const f=fixture();f.app.start();f.emit(Model.index+'/ordenes',{});assert.equal(f.app.state.loaded.ordenes,false);assert.equal(f.readiness[0].status,'error');
 f.app.retry();assert.equal(f.watches.filter(w=>w.active).length,4);assert.equal(f.readiness[0].status,'cancel');f.app.reset();
});
test('role-changed must retire complete-controller read context even without logout',()=>{
 const f=fixture();f.app.start();f.window.svPuedeLeerDominio=()=>false;f.window.currentRole='tecnico';f.document.dispatchEvent(new Event('sisventas:role-changed'));
 assert.equal(f.watches.filter(w=>w.active).length,0);assert.equal(f.app.state.started,false);
});
for(const kind of ['epoch','permissionRevision'])test('global active indicator rejects late '+kind+' callback for same UID/Auth',()=>{
 const f=fixture(),statuses=[];f.commercial.watchActive(status=>statuses.push(status));const w=f.watches[0];
 if(kind==='epoch')f.window._svOperacionesSesionEpoch++;else f.window.PERMISOS_ROLES.admin.indiceRevision++;
 w.next({val:()=>null});assert.equal(statuses.length,0,'prior read context must not mark projection clear');
});
test('global error callback rejects changed UID as strictly as success callback',()=>{
 const f=fixture(),statuses=[];f.commercial.watchActive(status=>statuses.push(status));f.window.currentUserUid='other-fixture';f.watches[0].error(Error('fixture denied'));
 assert.equal(statuses.length,0);
});
for(const kind of ['epoch','permissionRevision'])test('material projection rejects '+kind+' change while same list object and UID remain',()=>{
 const f=fixture(),list={fbKey:'fixture_list',purchaseOperationId:'operation_fixture'},statuses=[];f.app.state.activeList=list;f.projection(list,status=>statuses.push(status));
 f.emit('sv_purchase_commercial_active',null);f.emit('sisventas/listas_materiales/fixture_list/purchaseProjectionOperationId',null);f.emit('sv_purchase_pending/operation_fixture',true);const count=statuses.length;
 if(kind==='epoch')f.window._svOperacionesSesionEpoch++;else f.window.PERMISOS_ROLES.admin.indiceRevision++;
 f.emit('sv_purchase_pending/operation_fixture',null);assert.equal(statuses.length,count,'old projection may not enable controls');
});
test('material pointer replacement retires previous pending callback without reading roots',()=>{
 const f=fixture(),list={fbKey:'fixture_list',purchaseOperationId:'operation_fixture'},statuses=[];f.app.state.activeList=list;const stop=f.projection(list,s=>statuses.push(s));
 f.emit('sisventas/listas_materiales/fixture_list/purchaseProjectionOperationId',null);const old=f.watches.find(w=>w.p==='sv_purchase_pending/operation_fixture');
 f.emit('sisventas/listas_materiales/fixture_list/purchaseProjectionOperationId','operation_second');const n=statuses.length;old.next({val:()=>null});assert.equal(statuses.length,n);
 assert.equal(f.watches.some(w=>['sisventas','sisventas/listas_materiales','sv_purchase_pending'].includes(w.p)),false);stop();assert.equal(f.watches.filter(w=>w.active).length,0);
});
console.log('AUDIT_SOURCE_SHA256',crypto.createHash('sha256').update(source).digest('hex'));

test('authorized same-UID context transitions replace four sources once without touching durable operation ID',()=>{
 const f=fixture();f.app.start();const descriptor=f.storage.get('sv:purchase:commercial:fixture');
 for(const change of [()=>f.window._svOperacionesSesionEpoch++,()=>f.window.PERMISOS_ROLES.admin.indiceRevision++,()=>{f.window.fbDB={app:f.window.fbApp};const next=Commercial.create(f.window);next.install(f.sdk);f.window.SVPurchaseCommercial=next;},()=>{f.window.fbAuth.currentUser={uid:'fixture'};}]){
  const previous=f.watches.slice();change();f.document.dispatchEvent(new Event('sisventas:session-changed'));
  assert.equal(previous.filter(w=>w.active).length,0);assert.equal(f.watches.filter(w=>w.active).length,4);
  const count=f.watches.length;f.app.start();assert.equal(f.watches.length,count,'no duplicate restart');
  for(const w of previous){w.next({val:()=>assert.fail('retired source inspected')});w.error(Error('old error'));}
  assert.equal(f.storage.get('sv:purchase:commercial:fixture'),descriptor);
 }
 f.app.reset();f.app.reset();assert.equal(f.watches.every(w=>w.stopCalls===1),true);
});
test('new UID obtains fresh sources; in-place role revision invalidates before reading a summary',()=>{
 const f=fixture();f.app.start();const old=f.watches.find(w=>w.p===Model.index+'/ordenes');
 f.window.currentUserUid='new-fixture';f.window.fbAuth.currentUser={uid:'new-fixture'};f.document.dispatchEvent(new Event('sisventas:session-changed'));
 old.next({val:()=>assert.fail('old UID snapshot inspected')});assert.equal(f.watches.filter(w=>w.active).length,4);
 f.window.PERMISOS_ROLES.admin.indiceRevision++;const current=f.watches.findLast(w=>w.p===Model.index+'/ordenes');
 current.next({val:()=>assert.fail('permission-revoked snapshot inspected')});assert.equal(f.watches.filter(w=>w.active).length,0);assert.equal(f.app.state.orders.length,0);
});
test('synchronous SDK callback that retires global context still unsubscribes exactly once',()=>{
 const f=fixture({onSubscribe(w,r){if(w.p==='sv_purchase_commercial_active'){r._svOperacionesSesionEpoch++;w.next({val:()=>assert.fail('stale synchronous snapshot')});}}});
 f.app.start();assert.equal(f.watches.length,1,'no summary subscription after context retirement');assert.equal(f.watches[0].active,false);assert.equal(f.watches[0].stopCalls,1);assert.equal(f.app.state.started,false);
 f.app.reset();assert.equal(f.watches[0].stopCalls,1);
});
test('synchronous summary callback cancellation retires readiness and opens no later source',()=>{
 const f=fixture({onSubscribe(w,r){if(w.p===Model.index+'/ordenes'){r.document.dispatchEvent(new Event('sisventas:session-ended'));w.next({val:()=>assert.fail('late synchronous summary inspected')});}}});
 f.app.start();assert.equal(f.watches.length,2);assert.equal(f.watches.every(w=>!w.active&&w.stopCalls===1),true);assert.equal(f.readiness[0].status,'cancel');
});
test('material projection stop during synchronous global callback opens no pointer and is idempotent',()=>{
 const f=fixture({onSubscribe(w){if(w.p==='sv_purchase_commercial_active')w.next({val:()=>null});}}),list={fbKey:'fixture_list'};f.app.state.activeList=list;
 const stop=f.projection(list,()=>{f.window._svOperacionesSesionEpoch++;});stop();stop();
 assert.equal(f.watches.length,1);assert.equal(f.watches[0].active,false);assert.equal(f.watches[0].stopCalls,1);
});
test('material projection retires every source before inspecting state-epoch or database changes',()=>{
 for(const change of [f=>f.app.state.epoch++,f=>{f.window.fbDB={};}]){
  const f=fixture(),list={fbKey:'fixture_list',purchaseOperationId:'operation_fixture'};f.app.state.activeList=list;
  const stop=f.projection(list,()=>{});f.emit('sisventas/listas_materiales/fixture_list/purchaseProjectionOperationId',null);change(f);
  const w=f.watches.find(w=>w.p==='sv_purchase_pending/operation_fixture');w.next({val:()=>assert.fail('retired projection inspected')});w.error(Error('old error'));stop();stop();
  assert.equal(f.watches.every(w=>!w.active&&w.stopCalls===1),true);
 }
});
test('scheduled startup from ended session cannot reopen sources under later session',()=>{
 const f=fixture();f.document.dispatchEvent(new Event('sisventas:session-ready'));assert.equal(f.timers.length,1);
 f.document.dispatchEvent(new Event('sisventas:session-ended'));f.window._svOperacionesSesionEpoch++;f.timers[0].fn();assert.equal(f.watches.length,0);
});
test('same-context session and role notifications do not reopen valid summary listeners',()=>{
 const f=fixture();f.app.start();const previous=f.watches.length;
 f.document.dispatchEvent(new Event('sisventas:session-changed'));f.document.dispatchEvent(new Event('sisventas:role-changed'));
 assert.equal(f.watches.length,previous);assert.equal(f.watches.filter(w=>w.active).length,4);f.app.reset();
});

test('permission revision refresh restarts summary reads after a stale callback without visiting Orders',()=>{
 const f=fixture();f.app.start();const old=f.watches.slice();f.window.PERMISOS_ROLES.admin.indiceRevision++;
 old.find(w=>w.p===Model.index+'/listas_materiales').next({val:()=>assert.fail('retired summary inspected')});
 assert.equal(f.app.state.started,false);f.document.dispatchEvent(new Event('sisventas:permissions-changed'));
 assert.equal(f.app.state.started,true);assert.equal(f.watches.filter(w=>w.active).length,4);
 const count=f.watches.length;f.document.dispatchEvent(new Event('sisventas:permissions-changed'));assert.equal(f.watches.length,count,'unchanged policy must not duplicate listeners');
 for(const w of old)assert.equal(w.stopCalls,1);f.app.reset();
});
test('entering Exterior directly starts its own material list reads after retirement',()=>{
 const f=fixture();const event=new Event('sisventas:page-changed');event.detail={page:'balancecompra'};f.document.dispatchEvent(event);
 assert.equal(f.app.state.started,true);assert.equal(f.watches.filter(w=>w.active).length,4);
 f.emit(Model.index+'/listas_materiales',index('listas_materiales',{victoria:{numero:'LV-1',origen:'venta',estado:'preparacion',ts:1},bianca:{numero:'LV-2',origen:'venta',estado:'preparacion',ts:2},closed:{numero:'LV-3',origen:'venta',estado:'completada',ts:3}}));
 assert.equal(f.app.state.lists.length,3);assert.equal(f.app.state.loaded.listas_materiales,true);f.app.reset();
});
test('permission refresh cannot restart purchases after access was revoked',()=>{
 const f=fixture();f.app.start();f.window.PERMISOS_ROLES.admin.indiceRevision++;f.window.svPuedeLeerDominio=()=>false;f.document.dispatchEvent(new Event('sisventas:permissions-changed'));
 assert.equal(f.app.state.started,false);assert.equal(f.watches.filter(w=>w.active).length,0);
});
