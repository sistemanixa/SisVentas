const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {functionSource}=require('./helpers/app-functions.cjs');
const {install}=require('../js/modules/client-account-legacy-reconcile.v1.js');

function fixture(){
 const listeners=new Map(),frames=[],nodes=new Map();let ready=false,errors=[],paints=0,calculations=0;
 const node=id=>nodes.get(id)||nodes.set(id,{innerHTML:'',textContent:'',value:'',style:{},setAttribute(){},removeAttribute(){}}).get(id);
 const doc={hidden:false,getElementById:node,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
 const root={document:doc,currentUserUid:'ficticio',currentRole:'administrativo',fbAuth:{currentUser:{uid:'ficticio'}},fbDB:{},PERMISOS_ROLES:{administrativo:{indiceRevision:1}},permisoModulo:()=>true,_svEsPaginaActiva:()=>true,svPuedeLeerDominio:()=>true,requestAnimationFrame:fn=>frames.push(fn),SVDataReadiness:{snapshotEpoch:()=>1,status:()=>({ready,errors,missing:ready?[]:['ventas']})},_historialPagosCompleto:[],ventasList:[],escapeHTML:String,_mostrarFecha:String,buscarCC(){},_svCrearIndicePagosVentas:()=>({}),_svPagosIndiceVenta:()=>[],_svPagosEmbebidosVenta:()=>[],_svConstruirCuentaCorriente(){calculations++;return {ficticio:{nombre:'Cliente ficticio',total:100,cobrado:20,ultimoPago:'—'}};}};
 root.window=root;vm.createContext(root);
 for(const name of ['_ccEsperarFuentesCompletas','renderTablaCuentaCorriente','actualizarConciliacionComercial'])vm.runInContext(functionSource(name),root);
 const reconcile=root.actualizarConciliacionComercial;root.actualizarConciliacionComercial=()=>{paints++;reconcile();};
 // Any accidental loader/query is a failure, including detail/history fetches.
 for(const key of ['fetch','fbGet','fbCargarVentas','fbCargarPagos','fbCargarClientes'])root[key]=()=>assert.fail('Unexpected read: '+key);
 function emit(type='sisventas:data-state-changed'){for(const fn of listeners.get(type)||[])fn({type});}
 function flush(){while(frames.length)frames.shift()();}
 return {root,node,emit,flush,start:()=>install(root),setReady(value){ready=value;},setErrors(value){errors=value;},paints:()=>paints,calculations:()=>calculations};
}

test('actual legacy callback before ready recovers saldo 80 without another read',()=>{
 const f=fixture();f.start();f.flush();f.root.actualizarConciliacionComercial();
 assert.match(f.node('cc-tbody').innerHTML,/Cargando cuentas/);assert.equal(f.calculations(),0);
 f.setReady(true);f.emit();f.emit();f.emit();assert.equal(f.calculations(),0);f.flush();
 assert.match(f.node('cc-tbody').innerHTML,/data-saldo="80"/);assert.equal(f.calculations(),1);
 const paints=f.paints();for(let i=0;i<10;i++)f.emit();f.flush();assert.equal(f.paints(),paints);
});
test('ready before callback and unchanged later events retain the same balance',()=>{
 const f=fixture();f.start();f.setReady(true);f.root.actualizarConciliacionComercial();f.emit();f.flush();
 assert.match(f.node('cc-tbody').innerHTML,/data-saldo="80"/);
 const count=f.calculations();f.emit();f.flush();assert.equal(f.calculations(),count);
});
test('ready with errors cannot calculate; recovery reconciles',()=>{
 const f=fixture();f.start();f.setReady(true);f.setErrors(['ventas']);f.emit();f.flush();
 assert.equal(f.calculations(),0);assert.match(f.node('cc-tbody').innerHTML,/No se pudieron verificar/);
 f.setErrors([]);f.emit();f.flush();assert.equal(f.calculations(),1);assert.match(f.node('cc-tbody').innerHTML,/data-saldo="80"/);
});
for(const [name,revoke] of Object.entries({permission:f=>f.root.permisoModulo=()=>false,domain:f=>f.root.currentRole='sin-acceso',auth:f=>f.root.fbAuth.currentUser={uid:'otro'},revision:f=>f.root.PERMISOS_ROLES.administrativo.indiceRevision++,database:f=>f.root.fbDB={},route:f=>f.root._svEsPaginaActiva=()=>false,hidden:f=>f.root.document.hidden=true,nativeClaim:f=>f.root.SVClientAccountHost={claimed:true},nativeActive:f=>f.root.SVClientAccountHost={active:()=>true},nativeCoordination:f=>f.root.SVClientAccountHost={coordinated:()=>true}})){
 test('discards queued work after '+name,()=>{const f=fixture();f.start();f.setReady(true);f.emit();revoke(f);f.flush();assert.equal(f.calculations(),0);});
}
test('return to page and visibility repaint once after retirement',()=>{
 const f=fixture();f.start();f.setReady(true);f.flush();assert.equal(f.calculations(),1);
 f.root._svEsPaginaActiva=()=>false;f.emit('sisventas:page-changed');f.flush();
 f.root._svEsPaginaActiva=()=>true;f.emit('sisventas:page-changed');f.flush();assert.equal(f.calculations(),2);
 f.root.document.hidden=true;f.emit('visibilitychange');f.root.document.hidden=false;f.emit('visibilitychange');f.flush();assert.equal(f.calculations(),3);
});
test('ended session stays retired until session-ready and dispose removes listeners',()=>{
 const f=fixture(),module=f.start();f.setReady(true);f.emit('sisventas:session-ended');f.emit();f.flush();assert.equal(f.calculations(),0);
 f.emit('sisventas:session-ready');f.flush();assert.equal(f.calculations(),0);
 f.emit();f.flush();assert.equal(f.calculations(),1);module.dispose();f.emit();f.flush();assert.equal(f.calculations(),1);
});

for(const installedBefore of [false,true])test('real ownership/readiness with one request, installed before callback: '+installedBefore,async()=>{
 const f=fixture(),r=f.root;let requests=0,callbacks=0;
 r.addEventListener=()=>{};r.URL=URL;r.AbortController=AbortController;r.AbortSignal=AbortSignal;
 r.CustomEvent=class{constructor(type){this.type=type;}};
 r.document.dispatchEvent=event=>f.emit(event.type);
 r.document.querySelectorAll=()=>[];r.document.querySelector=()=>null;
 const getNode=r.document.getElementById;r.document.getElementById=id=>id.startsWith('page-')?null:getNode(id);
 r.navigator={onLine:true};r.SISVENTAS_FUNCTIONS={cotizadorProveedor:'https://fake.invalid'};
 r.fbAuth.currentUser.getIdToken=async()=>'ficticio';
 r.fetch=async()=>{requests++;return{ok:true,status:200,headers:{get:()=>null},json:async()=>({ok:true,records:{v:{id:'FICTICIA'}}})};};
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/data-readiness.js'),'utf8'),r);
 r.SVDataReadiness.beginSource('clientes').ready();r.SVDataReadiness.beginSource('pagos').ready();
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/commercial-ownership.js'),'utf8'),r);
 if(installedBefore)f.start();
 r.SVCommercialOwnership.onValue('ventas',()=>{callbacks++;r.actualizarConciliacionComercial();});
 for(let i=0;i<10&&!callbacks;i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(callbacks,1);assert.match(f.node('cc-tbody').innerHTML,/Cargando cuentas/);
 assert.equal(r.SVDataReadiness.status(['ventas','pagos','clientes']).ready,true);
 f.flush();
 if(!installedBefore){assert.match(f.node('cc-tbody').innerHTML,/Cargando cuentas/);assert.equal(f.calculations(),0);f.start();f.flush();}
 assert.match(f.node('cc-tbody').innerHTML,/data-saldo="80"/);
 assert.equal(requests,1);assert.equal(callbacks,1);
});

test('domain revocation and native ownership already present never render legacy',()=>{
 for(const change of [r=>r.svPuedeLeerDominio=()=>false,r=>r.SVClientAccountHost={claimed:true},r=>r.SVClientAccountHost={active:()=>true},r=>r.SVClientAccountHost={coordinated:()=>true}]){
  const f=fixture();change(f.root);f.setReady(true);f.start();f.emit();f.flush();assert.equal(f.calculations(),0);
 }
});

test('preserves legacy readable-source scope without requiring private clientes',()=>{
 const f=fixture();f.root.svPuedeLeerDominio=key=>key!=='clientes';f.setReady(true);f.start();f.flush();assert.equal(f.calculations(),1);
});
test('changed readable-source scope retires queued work',()=>{
 const f=fixture();f.start();f.setReady(true);f.emit();f.root.svPuedeLeerDominio=key=>key!=='pagos';f.flush();assert.equal(f.calculations(),0);
});

for(const [name,change] of Object.entries({uid:r=>{r.currentUserUid='nuevo';r.fbAuth.currentUser={uid:'nuevo'};},role:r=>r.currentRole='administrador',auth:r=>r.fbAuth.currentUser={uid:'ficticio'},permissions:r=>r.PERMISOS_ROLES.administrativo.indiceRevision++,epoch:r=>r.SVDataReadiness.snapshotEpoch=()=>2})){
 test('fresh readiness replaces pending old actor: '+name,()=>{
  const f=fixture();f.start();change(f.root);
  f.root._historialPagosCompleto=[];f.root._ccMapActual=undefined;
  f.setReady(true);f.emit();f.emit();f.flush();
  assert.equal(f.calculations(),1);assert.match(f.node('cc-tbody').innerHTML,/data-saldo="80"/);
  f.emit();f.flush();assert.equal(f.calculations(),1);
 });
}

for(const type of ['sisventas:role-changed','sisventas:session-ready'])test(type+' alone never paints retained old data; fresh data can resume',()=>{
 const f=fixture();f.start();f.setReady(true);f.root.currentRole='administrador';
 f.emit(type);f.flush();assert.equal(f.calculations(),0);
 f.root._historialPagosCompleto=[];f.root._ccMapActual=undefined;f.emit();f.flush();assert.equal(f.calculations(),1);
});
for(const mode of ['ready','late','uid','revision','db','route','other','missing','permission','retired','afterMap']){
 test('Retorno clásico tras disponibilidad diferida · '+mode,async()=>{
  const f=fixture(),r=f.root,d=r.document;
  const Host=require('../js/modules/client-account-host.v1');
  let page='cobranzas',publish,opens=[],live=true;
  f.node('cc-tbody').replaceChildren=()=>{};const panel=f.node('cc-detail');panel.style.display='none';
  f.node('page-cuentacorriente').hasAttribute=()=>false;
  const content={scrollTop:0};d.querySelector=()=>content;d.scrollingElement={scrollTop:0};
  d.getElementById=id=>['modal-pago-cuenta','cc-native-pages','cc-age-filter','cc-movimientos'].includes(id)?null:f.node(id);
  Object.assign(r,{_svPaginaDesdeRuta:()=>page,_svEsPaginaActiva:id=>page===id,SV_CLIENT_ACCOUNTS_ROLLOUT:{schema:1,enabled:true},
   SVPurchaseProjectionAvailability:{subscribe(_,opts){publish=opts.onState;publish({status:'checking'});return ()=>{};}},
   SVClientAccountWriterProof:{resolve:async()=>({config:null})},svCargarDatosDePaginaActual(){},addEventListener(){},
   verCuentaClienteReal(key){opens.push(key);panel.style.display='block';r._ccCuentaKeyActual=key;},
   _ccCuentaKeyActual:'ficticio',_ccMapActual:{ficticio:{total:999}},_ccRetornoCobro:{vigente:()=>live&&r.currentUserUid==='ficticio',cuenta:'ficticio',scroll:80,scrollPagina:7},
   _svNavegandoAtras:false,_ccLimpiarCobroSeleccionado(){r._ccRetornoCobro=null;},
   svNavegarDirecto(id,cb){page=id;f.emit('sisventas:page-changed');cb();},
   setFiltroCC(){},volverListaCuentaCorriente(){panel.style.display='none';}
  });
  vm.runInContext(functionSource("volverACuentaDesdeCobro"),r);
  r.SVClientAccountHost=Host.install(r);await r.SVClientAccountHost.start();r.SVClientAccountLegacyReconcile=f.start();
  f.setReady(mode!=='late');r.volverACuentaDesdeCobro();f.flush();assert.deepEqual(opens,[]);
  if(mode==='uid')r.currentUserUid='other';
  if(mode==='revision')r.PERMISOS_ROLES.administrativo.indiceRevision++;
  if(mode==='db')r.fbDB={};
  if(mode==='route'){page='dashboard';f.emit('sisventas:page-changed');page='cuentacorriente';f.emit('sisventas:page-changed');}
  if(mode==='retired')live=false;
  if(mode==='afterMap'){const build=r._svConstruirCuentaCorriente;r._svConstruirCuentaCorriente=()=>{live=false;return build();};}
  if(mode==='permission')r.permisoModulo=m=>m!=='cobranzas';
  if(mode==='other')r._ccCuentaKeyActual='other';
  if(mode==='missing')r._svConstruirCuentaCorriente=()=>({another:{nombre:'ficticio',total:23,cobrado:0}});
  publish({status:'ready',revision:'a'});await new Promise(setImmediate);f.flush();
  if(mode==='late'){assert.deepEqual(opens,[]);f.setReady(true);f.emit();f.flush();}
  await new Promise(setImmediate);
  if(['late','ready'].includes(mode)){assert.deepEqual(opens,['ficticio']);assert.equal(content.scrollTop,80);assert.equal(r._ccMapActual.ficticio.total,100);}
  else assert.deepEqual(opens,[]);
 });
}
for(const change of ['permissions-changed','database-changed','session-changed','session-ended','role-changed','otra cuenta','sin cambio']){
 test('Retorno sin datos · descarte definitivo · '+change,async()=>{
  const f=fixture(),r=f.root,d=r.document,opened=[];
  let page='cuentacorriente',checks=0;
  d.querySelector=()=>null;
  f.node('page-cobranzas').dataset={};
  Object.assign(r,{_svEsPaginaActiva:id=>id===page,_svNavegandoAtras:false,_ccFiltroActual:'todos',_cobFiltroActual:'todos',_cobPaginaActual:1,
   showPage(id){page=id;f.emit('sisventas:page-changed');},svNavegarDirecto(id,cb){r.showPage(id);cb();},
   setFiltroCC(){},setFiltroCob(){},volverListaCuentaCorriente(){f.node('cc-detail').style.display='none';},
   _ccCuentaKeyActual:'ficticio',_ccExtractoActual:{movimientos:[{tipo:'Pago',pagos:['p']}]},_cobroPagoPorKey:()=>({}),
   SVClientAccountHost:{legacyReady:true,async openLegacyReturn(id,valid){if(valid())opened.push(id);}}
  });
  for(const name of ['svCapturarContextoOperacion','_ccLimpiarCobroSeleccionado','_ccRetirarRetornoAnterior','abrirCobroDesdeCuentaCorriente','volverACuentaDesdeCobro'])vm.runInContext(functionSource(name),r);
  const api=r.SVClientAccountLegacyReconcile=f.start(),resume=api.resumePayment;
  api.resumePayment=ret=>resume({...ret,vigente(){checks++;return ret.vigente();}});
  r.abrirCobroDesdeCuentaCorriente(0);f.flush();
  assert.equal(page,'cobranzas');r.volverACuentaDesdeCobro();f.flush();
  assert.equal(page,'cuentacorriente');assert.ok(checks);assert.deepEqual(opened,[]);
  const before=checks;
  if(change==='otra cuenta'){
   r.showPage('dashboard');r._ccCuentaKeyActual='otra';r.showPage('cuentacorriente');
  }else if(change!=='sin cambio'){
   r.permisoModulo=()=>false;f.emit('sisventas:'+change);r.permisoModulo=()=>true;
   if(change==='session-ended')f.emit('sisventas:session-ready');
  }
  f.setReady(true);f.emit();f.flush();await Promise.resolve();
  assert.deepEqual(opened,change==='sin cambio'?['ficticio']:[]);
  if(change!=='sin cambio')assert.equal(checks,before,'la conciliación volvió a consultar el retorno retirado');
 });
}
