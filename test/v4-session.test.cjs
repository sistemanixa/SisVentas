'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Session=require('../js/core/v4/session');
const {load}=require('./helpers/app-functions.cjs');
const domains=require('../js/core/domain-read-policy');
const index=require('../js/core/permission-index');
const script=path=>fs.readFileSync(require.resolve(path),'utf8');
function fixture(browser=false){
  const app={options:{databaseURL:'https://demo.invalid'}};
  const user={uid:'u'};
  const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'u',currentRole:'admin',
    currentUser:'Operador',fbApp:app,fbAuth:{app,currentUser:user},fbDB:{app},
    PERMISOS_ROLES:index.build({admin:{bloqueados:[],acciones:{}},tecnico:{bloqueados:[],acciones:{}}}),
    TODOS_MODULOS:index.modules.map(id=>({id})),PERMISOS_DEFAULT:{},SVDomainReads:domains,AbortController,setTimeout(){},clearTimeout(){}};
  root.window=root;
  load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro',
    'permisoModulo','svPuedeLeerDominio']);
  vm.runInContext(script('../js/modules/action-permissions'),root);
  if(browser) vm.runInContext(script('../js/core/v4/session'),root);
  root.setTimeout=root.setInterval=root.fbGet=root.fbUpdate=()=>assert.fail('Sin sondeos ni E/S');
  const session=browser?root.SVV4Session.bind(root):Session.bind(root);
  return {root,session,emit:name=>root.document.dispatchEvent(new Event(name))};
}
for(const browser of [false,true])test('políticas reales, sin E/S, navegador='+browser,()=>{
  const {session:s,root}=fixture(browser),a=s.capture();
  assert.equal(s.capture(),a);
  assert.ok(Object.isFrozen(a));
  assert.equal(a.user,undefined);
  assert.equal(s.canRead(a,'reclamos'),true);
  assert.equal(s.canOpen(a,'venta'),true);
  assert.equal(s.canWrite(a,'ventas.crear'),true);
  assert.equal(s.canWrite(a,'soporte.resolver'),true);
  assert.equal(s.canWrite(a,'inventado'),false);
  assert.equal(s.canRead(a,'inventado'),false);
  assert.equal(s.current({...a}),false);
  root.PERMISOS_ROLES.admin.acciones.ventas={crear:false};
  assert.equal(s.canWrite(a,'ventas.crear'),false);
  assert.equal(s.canWrite(s.capture(),'ventas.crear'),false);
});
const changes={
  cuenta:r=>{r.currentUserUid='v';r.fbAuth.currentUser={uid:'v'};},
  autenticacion:r=>r.isAuthenticated=false,
  identidad:r=>r.fbAuth.currentUser={uid:'u'},
  rol:r=>r.currentRole='tecnico',
  epoch:r=>r._svOperacionesSesionEpoch=1,
  permisos:r=>r.PERMISOS_ROLES.admin.indiceRevision++,
  bloqueo:r=>r.PERMISOS_ROLES.admin.bloqueados.push('venta'),
  panel:r=>r.DASH_WIDGETS_CONFIG={metricas:{admin:false}},
  base:r=>r.fbDB={app:r.fbApp},
  url:r=>r.fbApp.options.databaseURL='https://otra.invalid',
  auth:r=>r.fbAuth={...r.fbAuth},
  app:r=>r.fbApp={...r.fbApp},
  vista:r=>r._impersonacionOriginal={uid:'u',usuarioFbKey:'otro'}
};
for(const [name,change] of Object.entries(changes))test('descarta respuesta tardía por '+name,async()=>{
  const {session:s,root}=fixture(),a=s.capture();
  let count=0;
  a.signal.addEventListener('abort',()=>count++);
  const pending=Promise.resolve().then(()=>s.current(a));
  change(root);
  assert.equal(await pending,false);
  assert.equal(s.canWrite(a,'ventas.crear'),false);
  assert.equal(count,1);
});
test('Ver como conserva lectura según rol y excluye escrituras y espacio personal',()=>{
  const {session:s,root}=fixture();
  root.SVPrivateFinancePortal={allowed:()=>true};
  const a=s.capture();
  assert.equal(s.privateAvailable(a),true);
  assert.equal(s.canRead(a,'gastospersonales'),false);
  assert.equal(s.canOpen(a,'gastospersonales'),false);
  root._impersonacionOriginal={uid:'u',usuarioFbKey:'tecnico1'};
  root.currentRole='tecnico';
  root.PERMISOS_ROLES.tecnico.bloqueados.push('soporte');
  const v=s.capture();
  assert.equal(a.signal.aborted,true);
  assert.equal(s.canRead(v,'reclamos'),false);
  assert.equal(s.canRead(v,'ordenesTrabajo'),true);
  assert.equal(s.canWrite(v,'ventas.crear'),false);
  assert.equal(s.privateAvailable(v),false);
  root._impersonacionOriginal={...root._impersonacionOriginal};
  assert.equal(s.current(v),false);
  root._impersonacionOriginal=null;
  root.SVPrivateFinancePortal.allowed=()=>false;
  assert.equal(s.privateAvailable(s.capture()),false);
});
test('eventos retiran la generación aunque se restablezca la misma cuenta',()=>{
  const {session:s,root,emit}=fixture();
  assert.equal(Session.bind(root),s);
  for(const event of ['sisventas:permissions-changed','sisventas:role-changed',
    'sisventas:database-changed','sisventas:session-changed','firebase-ready']){
    const a=s.capture();
    emit(event);
    assert.equal(a.signal.aborted,true);
    assert.equal(s.current(a),false);
  }
  const a=s.capture();
  emit('sisventas:session-ended');
  assert.throws(s.capture,{code:'SV_V4_SESSION'});
  emit('sisventas:session-ready');
  const b=s.capture();
  assert.notEqual(b,a);
  s.dispose();
  assert.equal(s.current(b),false);
  assert.throws(s.capture,{code:'SV_V4_SESSION'});
  assert.notEqual(Session.bind(root),s);
});
test('sesión parcial, bases incompatibles o revisión inválida no producen captura',()=>{
  for(const alter of [r=>delete r.currentUserUid,r=>r.fbAuth.currentUser=null,
    r=>r.fbDB.app={},r=>r.PERMISOS_ROLES.admin.indiceRevision=-1,r=>delete r.svCapturarContextoOperacion]){
    const {session,root}=fixture();alter(root);
    assert.throws(session.capture,{code:'SV_V4_SESSION'});
  }
});

test('Reclamos usa la sesión común y no entrega el lote tras revocar soporte.resolver',async()=>{
  const Adapter=require('../js/core/claim-document-adapter.v1');
  const Lists=require('../js/core/record-list-model'), Images=require('../js/core/stock-model-digest');
  const {session:s,root}=fixture();
  const claim={estado:'nuevo',creadorUid:'u',cliente:'Prueba',_svListRevision:1,_svListOperation:'antes'};
  const docs={'sisventas/reclamos/C':claim,'sisventas/listados_resumen/reclamos/C':Lists.summary('reclamos',claim)};
  const a=Adapter.create({capture:s.capture,current:s.current,
    allowed:(actor,kind)=>kind==='remote-close' && s.canRead(actor,'reclamos') && s.canWrite(actor,'soporte.resolver'),
    readFresh:async path=>docs[path],operationId:()=>'cerrar',now:()=>42,
    compareAndUpdate:()=>assert.fail('El escritor no debe recibir el lote')});
  const handle=await a.prepare({claimKey:'C',kind:'remote-close',expectedHash:Images.sourceDigest(claim)});
  root.PERMISOS_ROLES.admin.acciones.soporte={resolver:false};
  await assert.rejects(a.commit(handle),{code:'SV_CLAIM_SESSION'});
  assert.equal(claim.estado,'nuevo');
});
test('el portal privado real no concede acceso por ser administrador',()=>{
  const {session:s,root}=fixture();
  root.isAuthenticated=false;
  root.addEventListener=()=>{};
  vm.runInContext(script('../js/modules/private-finance-portal'),root);
  root.isAuthenticated=true;
  const actor=s.capture();
  assert.equal(s.privateAvailable(actor),false);
  assert.equal(s.canOpen(actor,'gastospersonales'),false);
  assert.equal(s.canWrite(actor,'gastospersonales.guardar'),false);
});
test('la misma captura no autoriza otro host ni sobrevive a invalidación manual',()=>{
  const a=fixture(),b=fixture(),actor=a.session.capture();
  assert.equal(b.session.current(actor),false);
  assert.equal(b.session.canWrite(actor,'ventas.crear'),false);
  a.session.invalidate();
  assert.equal(actor.signal.aborted,true);
  assert.equal(a.session.current(actor),false);
  assert.equal(b.session.current(b.session.capture()),true);
});
test('La sesión compartida invalida el guardado si cambian las acciones sin cambiar la revisión',async()=>{
  const {root}=fixture(true);
  vm.runInContext(script('../js/core/guarded-writes'),root);
  root.fbRef=()=>({});
  root.fbGet=async()=>{root.PERMISOS_ROLES.admin.acciones={guardar:false};};
  root.fbRunTransaction=()=>assert.fail('La escritura debía detenerse');
  await assert.rejects(root.SVGuardedWrites.save('a',{n:1},{n:2}),{code:'SV_SESSION_CHANGED'});
});
test('La sesión compartida permite un único envío y conserva el cambio independiente',async()=>{
  const {root}=fixture(true);
  vm.runInContext(script('../js/core/guarded-writes'),root);
  let writes=0;
  root.fbRef=()=>({});
  root.fbGet=async()=>{};
  root.fbRunTransaction=async(ref,run)=>{
    writes++;
    const after=run({n:1,otra:3});
    return {committed:true,snapshot:{val:()=>after}};
  };
  const after=await root.SVGuardedWrites.save('a',{n:1},{n:2});
  assert.equal(writes,1);
  assert.equal(after.n,2);
  assert.equal(after.otra,3);
});
test('La edición vincula registro, acción y actor hasta que se abandona la sesión',()=>{
  const {root,session,emit}=fixture(true);
  root.SVOperationRegistryV4=require('../js/core/v4/operation-registry');
  const guards=['venta.guardar','presupuesto.guardar','clientes.guardar'].map(id=>session.editGuard(id,{}));
  for(const allowed of guards)assert.equal(allowed(),true);
  assert.throws(()=>session.editGuard('venta.eliminar'));
  assert.throws(()=>session.editGuard('clientes.consultar'));
  emit('sisventas:session-ended');
  for(const allowed of guards)assert.equal(allowed(),false);
});
