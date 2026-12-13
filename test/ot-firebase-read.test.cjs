const test = require('node:test');
const assert = require('node:assert/strict');
const {create, isService} = require('../js/core/ot-firebase-read.v1.js');

const uid = 'actor';
const version = 'a'.repeat(48);
const paths = [
  'sisventas/config/stockFlow',
  'sisventas/ordenes_trabajo/ot 1',
  'sisventas/ordenes_trabajo/ot 1/stockTransition',
  'sisventas/inventario_operativo/p1',
  'sisventas/inventario_operativo/p1/stockTransition',
  'sisventas/compras_resumen/inventario_operativo/p1',
  'sisventas/productos/p1'
];

function fixture(overrides = {}) {
  const calls = [];
  const auth = {token:'fictitious',claims:{svAccessVersion:version}};
  const actor = {uid,user:{uid,getIdTokenResult:async () => auth}};
  let active = true;
  const transport = create({
    databaseURL:'https://test.invalid',
    capture:() => actor,
    current:snapshot => active && snapshot === actor,
    fetch:async (url, options) => {
      calls.push({url:new URL(url),options});
      return Response.json({quantity:7});
    },
    ...overrides
  });
  return {transport,calls,auth,actor,retire:() => {active = false;}};
}

test('only individual authorized paths use authenticated no-cache GET', async () => {
  const {transport,calls} = fixture();
  assert.equal(await transport.refreshAccess(), version);
  assert.equal(calls.length, 0);
  for (const path of paths) assert.deepEqual(await transport.readFresh(path), {quantity:7});
  assert.deepEqual(calls.map(call => decodeURIComponent(call.url.pathname)), paths.map(path => '/'+path+'.json'));
  assert.ok(calls.every(({url,options}) => url.searchParams.get('auth') === 'fictitious' &&
    [...url.searchParams].length === 1 && options.method === 'GET' && options.cache === 'no-store' &&
    options.credentials === 'omit' && options.redirect === 'error'));
  for (const path of ['sisventas','sisventas/ordenes_trabajo','sisventas/productos/../p1','sisventas/config/preferencias',
    'sisventas/inventario_operativo/p1/otro','sv_access_resets/actor']) {
    await assert.rejects(transport.readFresh(path), {code:'SV_OT_READ_PATH'});
  }
  assert.equal(calls.length, paths.length);
});

test('missing, denied, oversized and token timeout have distinct outcomes', async () => {
  let response = Response.json(null);
  const {transport,actor} = fixture({maxBytes:32,fetch:async () => response});
  await transport.refreshAccess();
  assert.equal(await transport.readFresh(paths[1]), null);
  response = Response.json({error:'private server detail'}, {status:403});
  await assert.rejects(transport.readFresh(paths[1]), {code:'SV_OT_READ_DENIED'});
  response = Response.json({data:'x'.repeat(48)});
  await assert.rejects(transport.readFresh(paths[1]), {code:'SV_OT_READ_TOO_LARGE'});
  const short = fixture({timeoutMs:15});
  short.actor.user.getIdTokenResult = () => new Promise(() => {});
  await assert.rejects(short.transport.refreshAccess(), {code:'SV_OT_READ_TIMEOUT'});
  assert.throws(() => short.transport.accessVersion(), {code:'SV_OT_READ_SESSION'});
});

test('a changed token and a retired session prevent reads and stale readback', async () => {
  const first = fixture();
  await first.transport.refreshAccess();
  first.auth.claims.svAccessVersion = 'b'.repeat(48);
  await assert.rejects(first.transport.readFresh(paths[1]), {code:'SV_OT_READ_SESSION'});
  assert.equal(first.calls.length, 0);
  const second = fixture({fetch:async () => {
    second.retire();
    return Response.json({quantity:7});
  }});
  await second.transport.refreshAccess();
  await assert.rejects(second.transport.readFresh(paths[1]), {code:'SV_OT_READ_SESSION'});
});

test('service classification matches the lifecycle model and includes historical annotations', () => {
  assert.equal(isService({desc:'12 - Configuración remota'}), true);
  assert.equal(isService({}, {categoria:'Instalación'}), true);
  assert.equal(isService({clase:'servicio'}), true);
  assert.equal(isService({desc:'Cable para instalación'}, {nombre:'Cable'}), false);
});
