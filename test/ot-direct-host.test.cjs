'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Host = require('../js/core/ot-direct-host.v1');
const Reader = require('../js/core/ot-firebase-read.v1');
const Session = require('../js/core/stock-clean-ot-session.v1');
const Lifecycle = require('../js/modules/ot-lifecycle');

function fixture() {
  const app = {options:{databaseURL:'https://fixture.invalid/'}};
  const user = {uid:'actor',getIdTokenResult:async () => ({token:'fixture-token',claims:{}})};
  const requests = [];
  const storage = new Map();
  const root = {
    fbApp:app, fbDB:{app}, fbAuth:{app,currentUser:user},
    currentUserUid:'actor', currentRole:'admin', PERMISOS_ROLES:{admin:{indiceRevision:3}},
    SVOTFirebaseRead:Reader, SVStockCleanOTSession:Session,
    sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    crypto:{randomUUID:()=> 'fixture-op'}, fbRef:()=>assert.fail('No write reference'), fbUpdate:()=>assert.fail('No writes'),
    async fetch(input, options) {
      const url = new URL(input);
      assert.equal(url.origin,'https://fixture.invalid');
      assert.equal(url.searchParams.get('auth'),'fixture-token');
      assert.equal(options.method,'GET');
      const path = url.pathname;
      requests.push(path);
      return Response.json(path.endsWith('/stockFlow.json') ? {schema:1,ready:true,cutId:'demo'} :
        {stockFlowRevision:1,materiales:[{productoKey:'p'}]});
    }
  };
  root.SVOTLifecycle = Lifecycle.create(root);
  return {root,user,requests};
}

test('explicit installation connects real reader, lifecycle and session without reading records at startup', async () => {
  const {root,requests} = fixture();
  await assert.rejects(root.SVOTLifecycle.resolve({fbKey:'ot'}), /no está listo/i);
  await Host.install(root);
  assert.deepEqual(requests,[]);
  const handle = await root.SVOTLifecycle.prepare({fbKey:'ot',stockFlowRevision:1,materiales:[{productoKey:'p'}]}, {kind:'return'});
  assert.equal(handle.atomicStock,true);
  assert.deepEqual(requests.sort(),['/sisventas/config/stockFlow.json','/sisventas/ordenes_trabajo/ot.json']);
});

test('incomplete transport, unrelated database and impersonation never install', async () => {
  for (const alter of [
    root=>{delete root.fetch;}, root=>{root.fbDB={app:{}};}, root=>{root.fbAuth.app={};},
    root=>{root._impersonacionOriginal={};}, root=>{delete root.PERMISOS_ROLES.admin.indiceRevision;}
  ]) {
    const {root,requests}=fixture();
    alter(root);
    await assert.rejects(Host.install(root),{code:'SV_OT_DIRECT_HOST'});
    await assert.rejects(root.SVOTLifecycle.resolve({fbKey:'ot'}), /no está listo/i);
    assert.deepEqual(requests,[]);
  }
});

test('session retirement while obtaining the token leaves direct mode uninstalled', async () => {
  const {root,user,requests}=fixture();
  let finish;
  user.getIdTokenResult=()=>new Promise(resolve=>{finish=resolve;});
  const startup=Host.install(root);
  root._svOperacionesSesionEpoch=2;
  finish({token:'fixture-token',claims:{}});
  await assert.rejects(startup,{code:'SV_OT_READ_SESSION'});
  await assert.rejects(root.SVOTLifecycle.resolve({fbKey:'ot'}), /no está listo/i);
  assert.deepEqual(requests,[]);
});
