'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assertClaimDeletePermission, assertGeneratedClaimGraph, readClaimDeleteTargets, assertClaimCascade} = require('../cotizador/claim-delete-policy');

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
