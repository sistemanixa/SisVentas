'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {start}=require('./helpers/employee-resources-full-app-fixture.cjs');
const Session=require('../js/core/v4/session'),Permissions=require('../js/core/permission-index');
const {createDocument}=require('./helpers/exterior-tabs-dom.cjs');
async function context(t){
 const local=await start({role:'admin',financial:true});t.after(()=>local.close());
 const script=await (await fetch(local.url+'/fixture-bootstrap.js')).text();
 const root={document:createDocument(),fetch,URL,Response,location:{origin:local.url},localStorage:{setItem(){}},addEventListener(){},queueMicrotask,console};root.window=root;vm.createContext(root);vm.runInContext(script,root);
 root.isAuthenticated=true;root.currentUserUid='fixture';root.currentRole='admin';root.PERMISOS_ROLES=Permissions.build({admin:{bloqueados:[],acciones:{}}});
 root.svCapturarContextoOperacion=()=>{const uid=root.currentUserUid,user=root.fbAuth.currentUser;return()=>root.currentUserUid===uid&&root.fbAuth.currentUser===user;};
 return{local,root};
}
test('served employee fixture carries the actual v4 app identity for Auth and Database',async t=>{
 const {root,local}=await context(t),session=Session.bind(root),actor=session.capture();
 assert.equal(session.current(actor),true);assert.equal(root.fbDB.app,root.fbApp);assert.equal(root.fbAuth.app,root.fbApp);
 assert.equal(root.fbApp.options.databaseURL,'https://employee-fixture.invalid');assert.equal(local.calls.length,0);assert.equal(root.__moduleAudit.writes.length,0);
 root.fbDB.app={options:{databaseURL:root.fbApp.options.databaseURL}};assert.equal(session.current(actor),false);assert.throws(()=>session.capture(),{code:'SV_V4_SESSION'});
});
test('old missing app metadata reproduces the real financial session rejection before business IO',async t=>{
 const {root,local}=await context(t);delete root.fbApp;delete root.fbDB.app;delete root.fbAuth.app;
 assert.throws(()=>Session.bind(root).capture(),{code:'SV_V4_SESSION'});assert.equal(local.calls.length,0);assert.equal(root.__moduleAudit.writes.length,0);
});