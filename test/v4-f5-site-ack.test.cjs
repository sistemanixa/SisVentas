'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),sqlite=require('node:sqlite');
const {createCoordinatedBackend}=require('./helpers/coordinated-backend.cjs');
const Identity=require('../cotizador/commercial-models/client-identity-model');
// Compartir el formulario, el guard y el proveedor SQLite de F5. Sólo se amplía
// la semilla antes de construir los índices. No se reescribe ningún resultado.
const src=fs.readFileSync(require.resolve('./v4-f5-account-history.test.cjs'),'utf8');
const cut=src.indexOf("test('F5 · Cuenta distribuye");
a.ok(cut>0);
function dependency(id){
 if(id!=='./helpers/coordinated-backend.cjs')return require(id);
 return {createCoordinatedBackend(input,options){
  return createCoordinatedBackend({...input,
   clientes:{c:{...input.clientes.c,direccion:'Calle Uno 1'},other:{id:'other',nombre:'Otra sede',direccion:'Calle Dos 2'}},
   clientes_unificados:{g:{principalLegacyFbKey:'c',legacyFbKeys:['c','other']}},
   clientes_unificados_indice:{c:{clienteKey:'g'},other:{clienteKey:'g'}}
  },options).then(b=>{
   const {state}=b,cfg=state.sv_client_accounts_config;
   const writer={schema:1,generation:cfg.generation,scopeBootstrapVersion:1,writerMode:'coordinated-v1'};
   Object.assign(cfg,writer);
   state.sv_commercial_pages_config.accountWriter=writer;
   return b;
  });
 }};
}
dependency.resolve=require.resolve;
const {setup,operator,balances,verified,shared,H,History,Account}=vm.compileFunction(
 src.slice(0,cut)+'\nreturn {setup,operator,balances,verified,shared,H,History,Account};',['require'])(dependency);

function seed(t){
 return setup(t,{scoped:true,alter({ventas}){
  ventas.a.domicilioFbKey='c';
  ventas.b.domicilioFbKey='other';
 }});
}
async function select(s,o){
 const {c}=o,v=await balances(s),id=v.account.id;
 const state=s.initial,identity=Identity.create({clients:state.clientes,index:state.clientes_unificados_indice,structures:state.clientes_unificados});
 a.equal(v.account.identity.recordKey,'c');a.equal(v.account.identity.sourceKey,'g');
 a.deepEqual(['a','b'].map(k=>identity.resolveAddress(state.ventas[k]).key),['c','other']);
 function site(key){
  a.equal(identity.resolve({clienteFbKey:key}).sourceKey,'g');
  c._ccCuentaKeyActual=id;c._ccClienteKeyActual=key;c._ccNombreActual=state.clientes[key].nombre;
 }
 site('c');
 c.document.getElementById('modal-pago-cuenta')._ccOrigenPago={
  db:c.fbDB,cuenta:id,cliente:'c',vigente:c.svCapturarContextoOperacion()
 };
 let closes=0;c.cerrarPagoCuentaCorriente=()=>closes++;
 return {
  change(){site('other');c.document.getElementById('ccp-referencia').value='Borrador de la segunda sede';},
  check(){
   a.equal(c._ccCuentaKeyActual,id);a.equal(c._ccClienteKeyActual,'other');
   a.equal(c.document.getElementById('ccp-referencia').value,'Borrador de la segunda sede');
   a.equal(closes,0);a.equal(c._pagoCuentaGuardando,false);
   a.deepEqual(o.notices,[]);
  }
 };
}
async function atAck(s,o,action,change,drop){
 const entered=Promise.withResolvers(),release=Promise.withResolvers();
 s.drop=drop;s.cut=drop;
 s.beforePublish=()=>{entered.resolve();return release.promise;};
 const task=action();
 try{
  await Promise.race([entered.promise,task.then(()=>a.fail(o.notices.join()+' '+s.lastError))]);
  const {id}=s.requests.at(-1);
  a.equal(s.db.point('sv_labor_receipts/'+id+'/result/committed'),true);
  a.equal(s.db.count(),s.requests.length);
  a.throws(()=>s.host.readPoint(H.ROOT+'/records/b'),{code:'SV_HISTORY_REVIEW'});
  change();
 }finally{release.resolve();s.beforePublish=null;}
 if(drop){
  const pending=await Promise.race([o.unknown,task.then(()=>a.fail(o.notices.join()))]);
  a.equal(pending.id,s.requests.at(-1).id);a.equal(o.recovery.state().id,pending.id);
  o.recovery.clear();
 }
 await task;
 s.cut=false;
 a.equal(s.events.at(-1).historyStatus,drop?'pending':'ready');
 if(drop)for(const k of ['a','b'])a.throws(()=>s.host.readPoint(H.ROOT+'/records/'+k),{code:'SV_HISTORY_REVIEW'});
}
async function reopen(s,o,drop,count){
 const before=s.db.load(),old=s.requests.at(-1);
 const opening=await s.recovering();
 if(drop)a.equal(opening.historyStatus,'ready');else a.equal(opening.status,'none');
 const after=s.db.load();
 a.deepEqual(after.sisventas,before.sisventas);
 a.deepEqual(after.sv_labor_receipts,before.sv_labor_receipts);
 const next=await operator(s,'cuenta',1,o.session);
 if(drop){
  a.throws(()=>next.recovery.assertAvailable(),{code:'SV_LABOR_PENDING_OPERATION'});
  a.equal((await next.recovery.check()).status,'confirmed');
  a.deepEqual(s.checks.at(-1),{id:old.id,digest:s.db.point('sv_labor_receipts/'+old.id+'/digest')});
 }
 a.equal((await next.recovery.check()).status,'none');
 a.equal(s.requests.length,count);a.deepEqual(s.db.load(),after);
 a.deepEqual(s.host.counters,{commands:0,business:0,published:drop?1:0});
}

for(const drop of [false,true])test('F5 · misma cuenta, cambio de sede durante el acuse '+(drop?'perdido':'tardío')+', reapertura y anulación',async t=>{
 const s=await seed(t),o=await operator(s,'cuenta',150.25),form=await select(s,o);
 await atAck(s,o,()=>o.start(),form.change,drop);
 form.check();
 const docs=shared(s);
 await reopen(s,o,drop,1);await verified(s,[10000,5025],1);
 const payments=Object.values(s.db.point('sisventas/pagos'));
 const first=payments.find(p=>p.ventaFbKey==='a'),second=payments.find(p=>p.ventaFbKey==='b');
 a.deepEqual(payments.map(p=>p.clienteFbKey),['c','c']);
 const u=await operator(s,'cobranzas',1,o.session);
 await atAck(s,u,()=>u.c.anularPago(second.fbKey),()=>{},drop);
 await reopen(s,u,drop,2);await verified(s,[10000,0],2);
 a.deepEqual(s.db.point('sisventas/pagos/'+first.fbKey),first);
 a.deepEqual(shared(s),docs);
 a.equal(s.checks.length,drop?2:0);
 for(const k of ['clientes','clientes_unificados','clientes_unificados_indice'])a.deepEqual(s.db.point('sisventas/'+k),s.initial[k]);
});

function fork(s,id){
 const app={},auth={currentUser:{uid:'u'}},db={app},log=[],seen=new Map();
 const sale=Promise.withResolvers(),account=Promise.withResolvers(),release=Promise.withResolvers();
 const source='sisventas/ventas/b',path='sv_client_accounts/v1/records/all/'+id;
 async function read(p,isHistory){
  const row=isHistory?s.host.readPoint(p):s.db.point(p);
  log.push(p);seen.set(p,row);
  if(p===source||p===path){
   (p===source?sale:account).resolve();
   await release.promise;
  }
  return row;
 }
 const env={SVSalePaymentHistorySDK:true,fbDB:db,fbAuth:{...auth,app},currentUserUid:'u',currentRole:'admin',
  PERMISOS_ROLES:{admin:s.db.point('sv_permisos/admin')},permisoModulo:m=>s.db.point('sv_permisos/admin/indiceModulos/'+m)===true,
  location:{hash:'#/detalle'},document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>({style:{}})}),
  fbRef:(_,p)=>p,fbGet:async p=>{const row=await read(p,true);return {val:()=>row};}};
 const accounts=Account.create({read:p=>read(p,false),
  capture:()=>({uid:'u',role:'admin',permissionRevision:1,auth,db,online:true,canReadAccounts:true,canReadPayments:true,route:'cuentacorriente'})});
 const api=History.create(env),opening=api.opening(()=>true);
 const detail=opening.read('b'),ledger=accounts.account(id);
 const entered=Promise.race([Promise.all([sale.promise,account.promise]),
  Promise.race([detail,ledger]).then(()=>a.fail('Lectura finalizada antes del cruce'))]);
 return {entered,seen,log,path,source,opening,detail,ledger,accounts,api,release:release.resolve};
}
test('F5 · anular entre original y revisión descarta ambas lecturas viejas, nueva consulta vigente y reposo',async t=>{
 const s=await seed(t),o=await operator(s,'cuenta',150.25);
 const form=await select(s,o);
 await atAck(s,o,()=>o.start(),form.change,false);
 form.check();
 const id=(await balances(s)).account.id;
 const second=Object.values(s.db.point('sisventas/pagos')).find(p=>p.ventaFbKey==='b');
 const u=await operator(s,'cobranzas',1),f=fork(s,id);
 t.after(()=>f.api.dispose());
 try{
  await f.entered;
  a.equal(f.seen.get(f.path).balanceCents,4975);
  a.equal(f.seen.get(f.source).totalPagado,50.25);
  await u.c.anularPago(second.fbKey);
  a.equal(s.events.at(-1).historyStatus,'ready');
 }finally{f.release();}
 await Promise.all([
  a.rejects(f.detail,/historial de cobros requiere actualización/),
  a.rejects(f.ledger,{code:'SV_PAGE_CHANGED'})
 ]);
 const old=f.seen.get(H.ROOT+'/records/b'),current=f.seen.get(H.ROOT+'/current/b');
 a.equal(old.revision+1,current.revision);
 a.throws(()=>f.opening.commit({...f.seen.get(f.source),fbKey:'b'}),/no corresponde/);
 await verified(s,[10000,0],2);
 // Medir las llamadas SQLite en este proceso aislado. El control positivo exige
 // lecturas reales. Se drena la cola sin atrasar ni adelantar ningún reloj.
 const meters=[];
 for(const m of ['get','all','iterate','run'])meters.push(t.mock.method(sqlite.StatementSync.prototype,m).mock);
 const stats=()=>({statementCalls:meters.reduce((n,spy)=>n+spy.callCount(),0),paths:f.log.length,
  commands:s.requests.length,checks:s.checks.length,measures:s.measures.length,timers:o.timers.length+u.timers.length});
 const first=stats(),now=await f.accounts.account(id);
 a.equal(now.account.balanceCents,10000);
 const fresh=f.api.opening(()=>true),sale=await fresh.read('b');
 fresh.commit(sale);a.equal(sale.totalPagado,0);
 const last=stats();
 a.ok(last.statementCalls>first.statementCalls);
 a.equal(last.paths-first.paths,8);
 for(let i=0;i<3;i++)await new Promise(resolve=>setImmediate(resolve));
 const end=stats(),delta=from=>Object.fromEntries(Object.keys(end).map(k=>[k,end[k]-from[k]]));
 t.diagnostic(JSON.stringify({active:delta(first),idle:delta(last)}));
 a.deepEqual(end,last);
});

function installed(s,o){
 const Host=require('../js/modules/client-account-host.v1');
 const nodes={},listeners=new Map(),log=[],notices=[];
 const node=()=>({style:{},setAttribute(){},removeAttribute(){},replaceChildren(){},querySelectorAll:()=>[],closest:()=>null,appendChild(){},insertBefore(){}});
 for(const id of ['cc-tbody','cc-native-pages','cc-met-clientes','cc-met-clientes-sub','cc-met-deuda','cc-met-vencidos','cc-met-vencidos-sub'])nodes[id]=node();
 const doc=Object.assign(new EventTarget(),{hidden:false,createElement:node,getElementById:id=>nodes[id]||null});
 const root={document:doc,CustomEvent,SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},currentUserUid:'u',currentRole:'admin',
  fbAuth:o.c.fbAuth,fbDB:o.c.fbDB,PERMISOS_ROLES:o.c.PERMISOS_ROLES,navigator:{onLine:true},_svPaginaDesdeRuta:()=> 'cuentacorriente',
  permisoModulo:m=>m==='cuentacorriente',svPuedeLeerDominio:d=>['ventas','pagos'].includes(d),
  SVClientAccountReader:Account,escapeHTML:String,notify:v=>notices.push(v),
  sessionStorage:o.session,SVServiceAuth:o.c.SVServiceAuth,SISVENTAS_FUNCTIONS:o.c.SISVENTAS_FUNCTIONS,
  fbRef:(_,p)=>p,fbOrderByKey:()=>({}),fbLimitToFirst:limit=>({limit}),fbQuery:(path,...opts)=>Object.assign({path},...opts),
  async fbGet(ref){
   const p=ref.path||ref;
   log.push(p);
   let v=s.db.point(p);
   if(ref.path)v=Object.fromEntries(Object.entries(v||{}).sort(([x],[y])=>x.localeCompare(y)).slice(0,ref.limit));
   return {val:()=>v};
  },
  fbOnValue(p,fn){
   a.ok(!listeners.has(p));listeners.set(p,fn);
   if(p.endsWith('_config'))fn({val:()=>s.db.point(p)});
   return ()=>listeners.delete(p);
  }
 };
 const host=Host.install(root);
 const recovery=root.SVLaborWriteRecovery=require('../js/core/labor-write-recovery').create(root);
 recovery.restore();
 return {nodes,log,root,host,recovery,listeners,notices};
}
test('F5 · reabrir Cuenta, consultar acuse en otra sede, refrescar sólo por revisión vigente tras anular',async t=>{
 const s=await seed(t),o=await operator(s,'cuenta',150.25);
 const form=await select(s,o);
 await atAck(s,o,()=>o.start(),form.change,true);
 form.check();
 a.equal((await s.recovering()).historyStatus,'ready');
 const next=await operator(s,'cuenta',1,o.session);
 const view=installed(s,next),{root,host,nodes,log,recovery,listeners}=view;
 await host.ensure();
 a.ok(host.active(),view.notices.join());
 a.match(nodes['cc-met-deuda'].textContent,/49,75/);
 const id=(await balances(s)).account.id;
 root._ccCuentaKeyActual=id;root._ccClienteKeyActual='c';
 const received=Promise.withResolvers(),send=Promise.withResolvers();
 root.fetch=async(...args)=>{
  const response=await next.c.fetch(...args);
  received.resolve();await send.promise;return response;
 };
 const prior=log.length;
 const check=recovery.check();
 await Promise.race([received.promise,check.then(()=>a.fail('Faltó la consulta del pendiente'))]);
 root._ccClienteKeyActual='other';send.resolve();
 a.equal((await check).status,'confirmed');
 await new Promise(resolve=>setImmediate(resolve));
 a.equal(log.length,prior);
 a.equal(root._ccClienteKeyActual,'other');a.equal(root._ccCuentaKeyActual,id);
 a.equal(s.checks.length,1);a.equal(s.requests.length,1);
 const u=await operator(s,'cobranzas',1,o.session);
 const second=Object.values(s.db.point('sisventas/pagos')).find(p=>p.ventaFbKey==='b');
 await u.c.anularPago(second.fbKey);
 const path='sv_client_accounts/v1/coverage/all',notify=listeners.get(path);
 a.equal(typeof notify,'function');
 const value=s.db.point(path);
 notify({val:()=>value});
 await new Promise(resolve=>setImmediate(resolve));
 a.match(nodes['cc-met-deuda'].textContent,/100,00/);
 a.equal(nodes['cc-met-clientes'].textContent,1);
 a.ok(log.length>prior);
 const after=log.length;
 notify({val:()=>value});
 await new Promise(resolve=>setImmediate(resolve));
 a.equal(log.length,after);
 a.equal(s.checks.length,1);a.equal(s.requests.length,2);a.equal(s.db.count(),2);
 a.deepEqual(s.direct,[]);
 t.diagnostic(JSON.stringify({boot:prior,refresh:after-prior,duplicate:log.length-after}));
});
