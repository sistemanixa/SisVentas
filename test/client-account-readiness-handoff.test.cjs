'use strict';
const Metadata=require('./helpers/client-account-mode-metadata.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Host=require('../js/modules/client-account-host.v1');
function fixture(){
 let route='cuentacorriente',configHook=null,config={schema:1,ready:true,generation:'g',writerMode:'coordinated-v1'},reads=0,legacyCalls=0;const projections=new Map(),listeners=new Map(),doc={hidden:false,getElementById:()=>null,addEventListener(n,fn){if(!listeners.has(n))listeners.set(n,[]);listeners.get(n).push(fn);}},r={document:doc,addEventListener(){},SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},fbDB:{},PERMISOS_ROLES:{admin:{indiceRevision:1}},navigator:{onLine:true},_svPaginaDesdeRuta:()=>route,permisoModulo:()=>true,svPuedeLeerDominio:()=>true,fbRef:(_,path)=>path,fbGet:async path=>{reads++;if(path==='sv_commercial_pages_config')await configHook?.();return {val:()=>Metadata.value(path,config)};},fbOnValue:(path,notify)=>{if(path==='sv_commercial_pages_config'||path==='sv_client_accounts_config'){projections.set(path,notify);notify({val:()=>Metadata.value(path,config)});}return()=>projections.delete(path);},svCargarDatosDePaginaActual:()=>{legacyCalls++;},SVClientAccountReader:{create:()=>({reset(){},totals:async()=>({generation:'g',revision:1,totals:{accounts:0,debtors:0,balanceCents:0}}),search:async()=>({generation:'g',revision:1,rows:[],cursor:null,hasMore:false})})}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../js/core/data-readiness'),'utf8'),{window:r,document:doc,URL,requestAnimationFrame(){}});r.SVClientAccountHost=Host.install(r);
 return {r,publish:ready=>projections.get('sv_client_accounts_config')({val:()=>Metadata.account({...config,ready})}),host:r.SVClientAccountHost,page:p=>{route=p;const event={type:'sisventas:page-changed',detail:{page:p}};for(const fn of listeners.get(event.type)||[])fn(event);},configHook:fn=>{configHook=fn;},config:value=>{config=value;},route:p=>{route=p;},reads:()=>reads,legacyCalls:()=>legacyCalls};
}
test('native account coverage has independent readiness and never completes original collections',async()=>{
 const f=fixture();await f.host.ensure();for(const key of ['ventas','pagos','clientes'])assert.equal(f.r.SVDataReadiness.status([key]).ready,false,key+' must not be completed by Accounts projection');assert.deepEqual(Array.from(f.r.SVDataReadiness.requirementsFor('cuentacorriente')),['clientAccounts']);assert.equal(f.r.SVDataReadiness.statusFor('cuentacorriente').ready,true);assert.equal(f.host.claimed,true);
});
test('late account page-changed invalidation cannot retire a newly registered full client source',async()=>{
 const f=fixture(),readiness=f.r.SVDataReadiness;await f.host.ensure();const directory=readiness.beginSource('clientes','full-client-snapshot');f.page('cobranzas');assert.equal(readiness.status(['clientAccounts']).ready,false);assert.equal(readiness.status(['clientes']).ready,false);directory.ready();assert.equal(readiness.status(['clientes']).ready,true);assert.equal(f.host.claimed,false);assert.deepEqual(Array.from(readiness.requirementsFor('cobranzas')),['ventas','clientes','pagos']);assert.equal(readiness.statusFor('cobranzas').ready,false);readiness.beginSource('ventas','full-sale-source').ready();readiness.beginSource('pagos','full-payment-source').ready();assert.equal(readiness.statusFor('cobranzas').ready,true);
});
test('valid original invalidation still rejects its stale response and requires a fresh generation',async()=>{
 const f=fixture(),readiness=f.r.SVDataReadiness;await f.host.ensure();const old=readiness.beginSource('clientes','old-original');f.page('cobranzas');readiness.invalidate('clientes');old.ready();old.cancel();assert.equal(readiness.status(['clientes']).ready,false);readiness.beginSource('clientes','fresh-original').ready();assert.equal(readiness.status(['clientes']).ready,true);
});
test('real Auth replacement while Accounts configuration is pending never claims data for the old session',async()=>{
 const f=fixture();let release,entered;const gate=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;});f.configHook(async()=>{entered();await gate;});const p=f.host.ensure();await started;f.r.fbAuth.currentUser={uid:'u'};release();await p;assert.notEqual(f.host.claimed,true);assert.equal(f.r.SVDataReadiness.status(['clientAccounts']).ready,false);for(const key of ['ventas','pagos','clientes'])assert.equal(f.r.SVDataReadiness.status([key]).ready,false);
});
test('rollout apagado mantiene el lector original sin consultar la proyección',async()=>{
 const f=fixture();f.r.SV_CLIENT_ACCOUNTS_ROLLOUT.enabled=false;
 for(let i=0;i<3;i++){
  assert.equal(f.host.claimed,false);
  assert.deepEqual(Array.from(f.r.SVDataReadiness.requirementsFor('cuentacorriente')),['ventas','clientes','pagos']);
 }
 assert.equal(f.reads(),0);await f.host.ensure();assert.equal(f.legacyCalls(),1);assert.equal(f.reads(),0);
 assert.equal(f.host.claimed,false);
 assert.deepEqual(Array.from(f.r.SVDataReadiness.requirementsFor('cuentacorriente')),['ventas','clientes','pagos']);
 assert.equal(f.r.SVDataReadiness.status(['clientAccounts']).ready,false);
});
for(const config of [null,{schema:1,ready:false,generation:'g',writerMode:'coordinated-v1'}]){
 test('Cuentas activas oculta saldos y conserva canal propio con configuración '+(config?'en actualización':'ausente'),async()=>{
  const f=fixture();f.config(config);await f.host.ensure();
  assert.equal(f.host.claimed,true);
  assert.equal(f.legacyCalls(),0);assert.equal(f.reads(),0);
  assert.deepEqual(Array.from(f.r.SVDataReadiness.requirementsFor('cuentacorriente')),['clientAccounts']);
  const status=f.r.SVDataReadiness.statusFor('cuentacorriente');
  assert.equal(status.ready,false);
  assert.deepEqual(Array.from(status.errors),config?[]:['clientAccounts']);
  for(const key of ['ventas','clientes','pagos'])assert.equal(f.r.SVDataReadiness.status([key]).ready,false);
 });
}
test('warm enter retired during await cannot stop the new full-client listener on Cobros',async()=>{
 const f=fixture();await f.host.ensure();const old=f.host.ensure();f.page('cobranzas');let stops=0;f.r._svClientesStop=()=>{stops++;};f.r._clientesListenerActivo=true;await old;assert.equal(stops,0);assert.equal(f.r._clientesListenerActivo,true);assert.equal(f.host.claimed,false);
});
test('rapid leave and re-entry rejects the prior visit before stopping sources for the new visit',async()=>{
 const f=fixture();await f.host.ensure();let stops=0;f.r.SVCommercialOwnership={stopDomain:()=>{stops++;}};const previous=f.host.ensure();f.page('cobranzas');f.route('cuentacorriente');const current=f.host.ensure();await Promise.all([previous,current]);assert.equal(stops,1);assert.equal(f.host.claimed,true);assert.equal(f.r.SVDataReadiness.statusFor('cuentacorriente').ready,true);
});
for(const page of ['detalle','dashboard','clientes'])test('late Account exit preserves already completed full destination sources: '+page,async()=>{
 const f=fixture(),readiness=f.r.SVDataReadiness;await f.host.ensure();for(const key of ['ventas','pagos','clientes'])readiness.beginSource(key,'full-original-'+page).ready();assert.equal(readiness.status(['ventas','pagos','clientes']).ready,true);f.page(page);assert.equal(readiness.status(['ventas','pagos','clientes']).ready,true);assert.equal(readiness.status(['clientAccounts']).ready,false);assert.equal(f.host.claimed,false);
});
test('late configuration failure from replaced Auth cannot put the new session in an Account error state',async()=>{
 const f=fixture();let reject,entered;const gate=new Promise((_,fail)=>{reject=fail;}),started=new Promise(resolve=>{entered=resolve;});f.configHook(async()=>{entered();await gate;});const p=f.host.ensure();await started;f.r.fbAuth.currentUser={uid:'u'};reject(Error('old session configuration denied'));await p;assert.equal(f.host.claimed,false);assert.equal(f.r.SVDataReadiness.status(['clientAccounts']).errors.length,0);
});
test('wrapped loader also ignores its obsolete configuration failure after Auth replacement',async()=>{
 const f=fixture();let reject,entered;const gate=new Promise((_,fail)=>{reject=fail;}),started=new Promise(resolve=>{entered=resolve;});f.configHook(async()=>{entered();await gate;});const p=f.r.svCargarDatosDePaginaActual('cuentacorriente');await started;f.r.fbAuth.currentUser={uid:'u'};reject(Error('obsolete wrapped request denied'));await p;assert.equal(f.host.claimed,false);assert.equal(f.r.SVDataReadiness.status(['clientAccounts']).errors.length,0);assert.equal(f.legacyCalls(),0);
});
test('cold visit leave/re-enter starts a new config flight and old finally cannot erase that flight',async()=>{
 const f=fixture(),flights=[];f.configHook(()=>new Promise(resolve=>flights.push(resolve)));const previous=f.host.ensure();assert.equal(flights.length,1);f.page('cobranzas');f.route('cuentacorriente');const current=f.host.ensure();assert.equal(flights.length,2,'the new visit must not reuse the previous visit boot');flights[0]();await previous;const joined=f.host.ensure();assert.equal(flights.length,2,'old finally must not clear the current boot');flights[1]();await Promise.all([current,joined]);assert.equal(f.host.claimed,true);assert.equal(f.r.SVDataReadiness.statusFor('cuentacorriente').ready,true);
});

test('un cambio remoto retira la disponibilidad anterior hasta releer las cuentas',async()=>{
 const f=fixture(),status=()=>f.r.SVDataReadiness.statusFor('cuentacorriente');
 await f.host.ensure();assert.equal(status().ready,true);
 f.publish(false);assert.equal(status().ready,false);
 assert.equal(f.legacyCalls(),0);
 f.publish(true);assert.equal(status().ready,false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(status().ready,true);assert.equal(f.legacyCalls(),0);
});
