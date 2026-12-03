'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assertClaimDeletePermission, assertGeneratedClaimGraph, readClaimDeleteTargets, assertClaimCascade, preserveUnresolvedClaim} = require('../cotizador/claim-delete-policy');

const admin = {uid:'admin', role:'admin', active:true};
const creator = {uid:'creator', role:'administrativo', active:true};
const claim = {creadorUid:'creator', usuario:'nombre anterior', ventaKey:'sale', otKey:'ot'};
const graph = {
  claimKey:'claim', claim, saleKey:'sale', otKey:'ot',
  sale:{origen:'reclamo', reclamoKey:'claim'},
  ot:{origen:'reclamo', reclamoFbKey:'claim', ventaFbKey:'sale'}
};

test('the configurable grant permits a verified administrator or the authenticated creator', () => {
  assert.doesNotThrow(() => assertClaimDeletePermission({actor:admin, grant:'all', claim}));
  assert.doesNotThrow(() => assertClaimDeletePermission({actor:creator, grant:'own', claim}));
});

test('disabled, foreign, inactive and impersonated identities cannot delete', () => {
  for (const [actor, grant] of [
    [admin, 'none'], [creator, 'all'], [{...creator, uid:'other'}, 'own'],
    [{...creator, viewing:true}, 'own'], [{...creator, active:false}, 'own']
  ]) assert.throws(() => assertClaimDeletePermission({actor, grant, claim}), {statusCode:403});
});

test('a historical display name alone does not prove ownership', () => {
  assert.throws(() => assertClaimDeletePermission({
    actor:creator, grant:'own', claim:{usuario:'creator'}
  }), {statusCode:403});
});

test('only an exact claim, generated sale and generated work order pass graph validation', () => {
  assert.doesNotThrow(() => assertGeneratedClaimGraph(graph));
  for (const overrides of [
    {sale:null}, {ot:{...graph.ot, _svListSummary:true}}, {claimKey:'claim/otro'},
    {sale:{...graph.sale, origen:'manual'}}, {sale:{...graph.sale, reclamoFbKey:'other'}},
    {ot:{...graph.ot, ventaFbKey:'other'}}, {claim:{...claim, otKey:'other'}}
  ]) assert.throws(() => assertGeneratedClaimGraph({...graph, ...overrides}));
});

test('point lookup hints use exact technical keys and reject contradictory aliases', () => {
  assert.deepEqual(readClaimDeleteTargets(claim), {saleKey:'sale', otKey:'ot'});
  assert.deepEqual(readClaimDeleteTargets({ventaId:'V-1', otId:'OT-2'}), {saleKey:null, otKey:null});
  assert.deepEqual(readClaimDeleteTargets({ventaKey:'sale'}), {saleKey:'sale', otKey:null});
  assert.throws(() => readClaimDeleteTargets({...claim, ventaFbKey:'other'}), {code:'SV_CLAIM_DELETE_LINK'});
  assert.throws(() => readClaimDeleteTargets({...claim, otFbKey:'other'}), {code:'SV_CLAIM_DELETE_LINK'});
  assert.throws(() => readClaimDeleteTargets({otKey:'ot/another'}), {code:'SV_CLAIM_DELETE_KEY'});
});

const complete = {
  claimKey:graph.claimKey,claim,saleKey:graph.saleKey,sale:graph.sale,
  orders:{ot:graph.ot},agenda:{}
};

test('the claim cascade proves the original sale and OT without editing records or amounts', () => {
  const sources = structuredClone({...complete,
    sale:{...graph.sale,total:950.14,importeCobrado:0},
    orders:{ot:{...graph.ot,materiales:[{vendida:2,entregada:0,instalada:0}]}},
    agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otFbKey:'ot',ventaFbKey:'sale'}}
  });
  const before = structuredClone(sources);
  assert.doesNotThrow(() => assertClaimCascade(sources));
  assert.deepEqual(sources, before);
  assert.doesNotThrow(() => assertClaimCascade(complete));
  assert.doesNotThrow(() => assertClaimCascade({
    claimKey:'claim',claim:{creadorUid:'creator'},saleKey:null,sale:null,orders:{},agenda:{}
  }));
});

test('the claim cascade rejects partial graphs, unrelated records and ambiguous events', () => {
  for (const overrides of [
    {orders:undefined},
    {orders:{}},
    {orders:{ot:graph.ot,extra:graph.ot}},
    {orders:{ot:{...graph.ot,origen:'manual'}}},
    {orders:{ot:{...graph.ot,reclamoFbKey:'otro'}}},
    {sale:{...graph.sale,otKey:'otra'}},
    {sale:{...graph.sale,reclamoKey:'otro'}},
    {orders:{},saleKey:null,sale:null},
    {agenda:{event:{tipo:'reclamo',otFbKey:'ot'}}},
    {agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'otro',otFbKey:'ot'}}},
    {agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otId:'OT-218'}}},
    {agenda:{event:{origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otFbKey:'ot',ventaFbKey:'otra'}}}
  ]) assert.throws(() => assertClaimCascade({...complete,...overrides}), {statusCode:409});
});

test('absence counts only for a root claim without derived records or dangling technical keys', () => {
  const empty = {claimKey:'claim',claim:{fbKey:'claim'},saleKey:null,sale:null,orders:{},agenda:{}};
  assert.doesNotThrow(() => assertClaimCascade(empty));
  for (const overrides of [
    {claim:null},
    {claim:{fbKey:'another-claim'}},
    {claim:{ventaKey:'missing-sale'}},
    {claim:{otKey:'missing-ot'}},
    {claim:{ventaId:'V-100'}},
    {claim:{ventaNumero:'V-100'}},
    {claim:{otId:'OT-100'}},
    {claim:{otNumero:100}},
    {saleKey:'sale'},
    {orders:{ot:graph.ot}},
    {agenda:{event:{tipo:'reclamo',origen:'reclamo',reclamoKey:'claim',otFbKey:'ot'}}}
  ]) assert.throws(() => assertClaimCascade({...empty,...overrides}), {statusCode:409});
});

test('an original with its own conflicting technical key cannot be deleted through the claim', () => {
  for (const overrides of [
    {sale:{...graph.sale,fbKey:'another-sale'}},
    {orders:{ot:{...graph.ot,fbKey:'another-ot'}}},
    {agenda:{event:{fbKey:'other-event',origen:'reclamo',tipo:'reclamo',reclamoKey:'claim',otFbKey:'ot'}}}
  ]) assert.throws(() => assertClaimCascade({...complete,...overrides}), {code:'SV_CLAIM_DELETE_SOURCE'});
});

const closeActor = {uid:'admin',name:'Admin ficticio',at:1000};
const derivedRemoval = {
  'sisventas/reclamos/claim':null,'sisventas/ventas/sale':null,'sisventas/ordenes_trabajo/ot':null
};

test('unresolved close keeps the claim and history and atomically removes the derived records', () => {
  const graph = {...complete, claim:{...claim,estado:'ot_activa',descripcion:'Evidencia ficticia',
    historial:[{texto:'Alta'}],ventaId:'V-1',otId:'OT-1',generacionOTPendiente:false}};
  const result = preserveUnresolvedClaim(graph,derivedRemoval,closeActor);
  const retained = result['sisventas/reclamos/claim'];
  assert.deepEqual(retained,{creadorUid:'creator',usuario:'nombre anterior',estado:'cerrado',
    resolucion:'sin_resolver',resuelto:false,cerradoEn:1000,descripcion:'Evidencia ficticia',
    historial:[{texto:'Alta'},{texto:'Reclamo cerrado sin resolver. Se retiraron la venta y la OT generadas.',
      autor:'Admin ficticio',actorUid:'admin',ts:1000}]});
  assert.equal(result['sisventas/ventas/sale'],null);
  assert.equal(result['sisventas/ordenes_trabajo/ot'],null);
  assert.equal(derivedRemoval['sisventas/reclamos/claim'],null);
  assert.deepEqual(graph.claim.historial,[{texto:'Alta'}]);
});

test('repair retains the original closure date and sparse history and removes proven Agenda', () => {
  const event = {origen:'reclamo',tipo:'reclamo',reclamoFbKey:'claim',otKey:'ot'};
  const graph = {...complete, claim:{...claim,estado:'cerrado',resolucion:'sin_resolver',cerradoEn:500,
    historial:{0:{texto:'Alta'},4:{texto:'Cierre'}}},agenda:{auto:event}};
  const result = preserveUnresolvedClaim(graph,{...derivedRemoval,'sisventas/agenda/auto':null},closeActor);
  assert.equal(result['sisventas/agenda/auto'],null);
  const retained = result['sisventas/reclamos/claim'];
  assert.equal(retained.cerradoEn,500);
  assert.deepEqual(retained.historial[4],{texto:'Cierre'});
  assert.match(retained.historial[5].texto,/retiradas/);
});

test('unresolved close refuses extra writes, financial history, missing descendants or a resolved claim', () => {
  for (const extra of [
    'sisventas/pagos/paid','inventario_operativo/product','sisventas/agenda/manual',
    'sisventas/presupuestos/quote','sisventas/ordenes_trabajo/other'
  ]) assert.throws(() => preserveUnresolvedClaim(complete,{...derivedRemoval,[extra]:null},closeActor), {code:'SV_CLAIM_CLOSE_SCOPE'});
  assert.throws(() => preserveUnresolvedClaim(complete,{'sisventas/reclamos/claim':null},closeActor), {code:'SV_CLAIM_CLOSE_SCOPE'});
  assert.throws(() => preserveUnresolvedClaim({...complete,claim:{...claim,estado:'cerrado',resolucion:'remota'}},
    derivedRemoval,closeActor), {code:'SV_CLAIM_CLOSE_STATE'});
});

test('closing a genuine claim without derivatives still records the unresolved outcome', () => {
  const root = {...complete,claim:{estado:'nuevo'},saleKey:null,sale:null,orders:{},agenda:{}};
  const patch = preserveUnresolvedClaim(root,{'sisventas/reclamos/claim':null},closeActor);
  assert.deepEqual(Object.keys(patch),['sisventas/reclamos/claim']);
  assert.equal(patch['sisventas/reclamos/claim'].resolucion,'sin_resolver');
});
