'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {load}=require('./helpers/app-functions.cjs');
const {source}=require('./helpers/active-app.js').readActiveApp();
const policy=require('../js/core/domain-read-policy');
const client=require('../js/core/permission-index');
const session=require('../js/core/v4/session');
const defaults=vm.runInNewContext(source.match(/var PERMISOS_DEFAULT = \{[\s\S]*?\n\};[\s\S]*?(?=var PERMISOS_ROLES = JSON.parse)/)[0]+'\nPERMISOS_DEFAULT');
const catalog=vm.runInNewContext(source.match(/var TODOS_MODULOS = \[[\s\S]*?\];/)[0]+'\nTODOS_MODULOS');
function setup(role){
 const app={options:{databaseURL:'https://demo.invalid'}};
 const root={document:new EventTarget(),isAuthenticated:true,currentUserUid:'u',currentRole:role,
  currentUser:'Demo',fbApp:app,fbAuth:{app,currentUser:{uid:'u'}},fbDB:{app},
  PERMISOS_DEFAULT:defaults,TODOS_MODULOS:catalog,SVDomainReads:policy,AbortController};
 root.window=root;const timers=[];root.setTimeout=(fn,ms)=>{const h=setTimeout(fn,ms);timers.push(h);return h};
 load(root,['svCapturarContextoOperacion','rolActualNormalizado','esAdmin','esModuloNuevoSinRegistro','permisoModulo','svPuedeLeerDominio']);
 vm.runInContext(fs.readFileSync(require.resolve('../js/core/access-control'),'utf8'),root);
 const s=session.bind(root);return {root,s,cleanup:()=>{timers.forEach(clearTimeout);s.dispose()}};
}

function lab(role,t){
 const {root,s,cleanup}=setup(role);t.after(cleanup);
 root.PERMISOS_ROLES=client.build(defaults);
 for(const file of ['action-permissions','office-stock-adapter']){
  vm.runInContext(fs.readFileSync(require.resolve('../js/modules/'+file),'utf8'),root);
 }
 return {root,s};
}
for(const role of Object.keys(defaults)){
 test('Kits catalog and actions '+role,t=>{
  const {root,s}=lab(role,t),actor=s.capture();
  assert.equal(s.canOpen(actor,'kits'),role!=='tecnico');
  assert.equal(s.canRead(actor,'kits'),true);
  assert.equal(s.canWrite(actor,'kits.editar'),['admin','administrativo'].includes(role));
  assert.equal(s.canWrite(actor,'kits.eliminar'),role==='admin');
  root._impersonacionOriginal={uid:'u',usuarioFbKey:'view'};
  assert.equal(s.current(actor),false);
  assert.equal(s.canWrite(s.capture(),'kits.editar'),false);
  assert.equal(s.canWrite(s.capture(),'kits.eliminar'),false);
 });
 test('Office requires separate index and role '+role,t=>{
  const {root,s}=lab(role,t),actor=s.capture(),eligible=['admin','administrativo'].includes(role);
  assert.equal(s.canOpen(actor,'stockoficina'),false);
  assert.equal(s.canWrite(actor,'stock.ajustar'),eligible);
  assert.equal(root.SVOfficeStockAdapter.create().session().allowed,false);
  const cfg=structuredClone(defaults);cfg[role].permitidos=['stockoficina'];
  root.PERMISOS_ROLES=client.build(cfg,['stockoficina'],root.PERMISOS_ROLES);
  const adapter=root.SVOfficeStockAdapter.create();
  assert.equal(s.current(actor),false);
  assert.equal(s.canOpen(s.capture(),'stockoficina'),eligible);
  assert.equal(adapter.session().allowed,eligible);
  root._impersonacionOriginal={uid:'u',usuarioFbKey:'view'};
  assert.equal(adapter.session().allowed,false);
  assert.equal(s.canWrite(s.capture(),'stock.ajustar'),false);
 });
}
for(const change of ['productos','stockoficina','action','role','db','uid','revision','logout']){
 test('Office scope retires on '+change,async t=>{
  const {root,s}=lab('administrativo',t),cfg=structuredClone(defaults);
  cfg.administrativo.permitidos=['stockoficina'];
  root.PERMISOS_ROLES=client.build(cfg,['stockoficina']);
  const prev=s.capture(),adapter=root.SVOfficeStockAdapter.create(),profile=root.PERMISOS_ROLES.administrativo;
  assert.equal(adapter.session().allowed,true);
  if(change==='action')profile.acciones={stock:{ajustar:false}};
  else if(change==='db')root.fbDB={app:root.fbApp};
  else if(change==='role')root.currentRole='tecnico';
  else if(change==='uid')root.currentUserUid='v';
  else if(change==='revision')profile.indiceRevision++;
  else if(change==='logout')root.fbAuth.currentUser=null;
  else profile.bloqueados.push(change);
  assert.equal(s.current(prev),false);
  const state=adapter.session();
  assert.equal(state.active&&state.allowed&&!state.viewAs,false);
  await assert.rejects(adapter.openPurchase('fixture'),/sesión o los permisos/);
 });
}
