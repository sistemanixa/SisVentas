'use strict';
const { lane, PUBLIC_CATALOG } = require('../../cloud-functions/product-picker-index/lanes');
const M = require('../../cloud-functions/product-picker-index/product-picker-search-model');

const and = (...terms) => terms.map(term => '(' + term + ')').join(' && ');
const or = (...terms) => terms.map(term => '(' + term + ')').join(' || ');
const oneOf = (value, values) => or(...values.map(name => value + " === '" + name + "'"));
const selector = "auth != null && auth.uid === 'sv-product-picker-projector' && auth.token.svProductPickerProjector === true";
const phase = name => "auth.token.phase === '" + name + "'";
const claim = name => 'auth.token.' + name;
const sku = latin => latin + ".matches(/^[A-Za-z0-9_-]{1,128}$/) && " + latin + " !== 'constructor' && " + latin + " !== 'prototype' && " + latin + " !== '__proto__'";
const gram = latin => latin + '.matches(/^([a-f0-9]{2}){3,12}$/)';
const n = (snap, key) => snap + ".child('" + key + "').val()";
const branch = (snap, name) => snap + ".child('" + name + "').child($key)";
const count = value => and(value + '.isNumber()', value + '.val() % 1 === 0', value + '.val() > 0', value + '.val() <= 9007199254740991');
const text = limit => and('newData.isString()', 'newData.val().length <= ' + limit);
const requiredText = limit => and(text(limit), 'newData.val().length > 0');
const hash = value => and(value + '.isString()', value + '.val().matches(/^[a-f0-9]{64}$/)');
const status = snap => oneOf(n(snap, 'status'), ['indexed','absent','review']);
const exists = snap => snap + '.exists()';
const after = 'newData.parent().parent()';
const gramAfter = after + '.parent()';
const identityAt = snap => n(branch(snap, 'projections'), 'identityHash');
const memberAt = (snap, bucket) => snap + ".child('identities').child(" + bucket + ").child($key)";
const projectionStatus = snap => n(branch(snap,'projections'),'status');
const agreement = snap => and(n(branch(snap,'projections'),'schema') + ' === 1',
  projectionStatus(snap) + ' === ' + n(branch(snap,'locks'),'status'),
  or(and(projectionStatus(snap) + " === 'indexed'", exists(branch(snap,'rows'))),
     and(projectionStatus(snap) + " !== 'indexed'", '!' + exists(branch(snap,'rows')))));
const declared = keys => 'newData.hasChildren(' + JSON.stringify(keys).replace(/"/g, "'") + ')';
const child = rule => ({ '.validate': rule });
const forbidOthers = { '$other': child('false') };
const rowFields = ['schema','productKey','code','name','unit','active','labor','category','brand','fields','sourceHash','survey'];

function subtree(laneId = 'internal') {
  const definition = lane(laneId);
  const paths = "root.child('" + definition.root + "')";
  const generation = and(n(paths + ".child('config')", 'schema') + ' === 1',
    n(paths + ".child('config')", 'modelHash') + " === '" + definition.modelHash + "'",
    n(paths + ".child('config')", 'generation') + ' === ' + claim('generation'));
  const old = branch(paths, 'locks');
  const scoped = and(selector, claim('lane') + " === '" + laneId + "'");
  const belongs = and(scoped, sku('$key'), claim('productKey') + ' === $key');
  const claimed = snap => and(n(snap,'generation') + ' === ' + claim('generation'),
    n(snap,'operationId') + ' === ' + claim('operationId'), n(snap,'fence') + ' === ' + claim('fence'));
  const leased = and(belongs, phase('commit'), generation, claimed(old),
    n(old,'phase') + " === 'leased'", n(old,'leaseUntil') + ' > now');
  const finish = snap => and(claimed(snap), n(snap,'phase') + " === 'committed'",
    n(snap,'leaseUntil') + ' === ' + n(old,'leaseUntil'), status(snap));
  const identityAgreement = snap => {
    const previous = identityAt(paths);
    const next = identityAt(snap);
    return and(or(next + ' === null', memberAt(snap, next) + '.val() === true'),
      or(previous + ' === null', previous + ' === ' + next, '!' + memberAt(snap, previous) + '.exists()'));
  };
  const finished = snap => and(leased, finish(branch(snap,'locks')), agreement(snap));
  const acq = and(belongs, phase('acquire'), generation, claimed('newData'), 'newData.exists()',
    n('newData','phase') + " === 'leased'", '!newData.child(\'status\').exists()',
    n('newData','leaseUntil') + ' > now', n('newData','leaseUntil') + ' <= now + 30000',
    or(and('!data.exists()', n('newData','fence') + ' === 1'),
      and('data.exists()', or(n('data','phase') + " === 'committed'", n('data','leaseUntil') + ' <= now'),
        n('newData','fence') + ' === ' + n('data','fence') + ' + 1')));
  const contextRead = and(scoped, oneOf(claim('phase'), ['config','bootstrap']));
  const keyedRead = and(belongs, oneOf(claim('phase'), ['read','acquire','commit']));
  return {
    '.read': false, '.write': false,
    v1: {
      config: { '.read': contextRead, '.write': false },
      locks: { '$key': {
        '.read': keyedRead,
        '.write': or(acq, and(leased, 'newData.exists()', finish('newData'), agreement(after), identityAgreement(after))),
        '.validate': and(declared(['schema','generation','operationId','fence','leaseUntil','phase']), n('newData','schema') + ' === 1'),
        schema: child('newData.val() === 1'), generation: child(and('newData.isString()', sku('newData.val()'))),
        operationId: child(hash('newData')), fence: child(count('newData')), leaseUntil: child(count('newData')),
        phase: child(oneOf('newData.val()', ['leased','committed'])),
        status: child(and(n('newData.parent()','phase') + " === 'committed'", oneOf('newData.val()', ['indexed','absent','review']))),
        ...forbidOthers
      }},
      rows: { '$key': {
        '.read': keyedRead, '.write': and(finished(after), 'newData.exists() === (' + projectionStatus(after) + " === 'indexed')"),
        '.validate': declared(rowFields),
        schema: child('newData.val() === 1'), productKey: child('newData.val() === $key'),
        code: child(requiredText(256)), name: child(requiredText(256)), unit: child(requiredText(256)),
        active: child('newData.val() === true'), labor: child(laneId === 'public' ? 'newData.val() === false' : 'newData.isBoolean()'),
        category: child(laneId === 'public' ? "newData.val() === 'COMPRAS PARAGUAY'" : text(16384)), brand: child(text(16384)), sourceHash: child(hash('newData')),
        fields: { '.validate': declared(M.FIELDS),
          ...Object.fromEntries(M.FIELDS.map(name => [name, child(laneId === 'public' && name === 'proveedor' ? "newData.val() === ''" : text(16384))])), ...forbidOthers },
        survey: { '.validate': declared(['central','comunicador','grabador']),
          ...Object.fromEntries(['central','comunicador','grabador'].map(name => [name, child(laneId === 'public' ? 'newData.val() === false' : 'newData.isBoolean()')])), ...forbidOthers },
        ...forbidOthers
      }},
      projections: { '$key': {
        '.read': keyedRead, '.write': and(finished(after), 'newData.exists()'),
        '.validate': and(declared(['schema','status']), status('newData'),
          or(and(n('newData','status') + " === 'indexed'", 'newData.child(\'rowHash\').exists()'),
             and(n('newData','status') + " !== 'indexed'", '!newData.child(\'rowHash\').exists()', '!newData.child(\'grams\').exists()'))),
        schema: child('newData.val() === 1'), status: child(oneOf('newData.val()', ['indexed','absent','review'])),
        rowHash: child(hash('newData')),
        identityHash: child(laneId === 'public'
          ? and(hash('newData'), n('newData.parent()', 'status') + " === 'indexed'") : hash('newData')),
        grams: { '.validate': 'newData.hasChildren()', '$gram': child(and(gram('$gram'), 'newData.val() === true')) }, ...forbidOthers
      }},
      grams: { '$gram': { '$key': {
        '.write': and(finished(gramAfter), gram('$gram'),
          'newData.exists() === ' + branch(gramAfter,'projections') + ".child('grams').child($gram).exists()"),
        '.validate': 'newData.val() === true'
      }}},
      identities: { '$identity': { '$key': {
        '.write': and(finished(gramAfter), '$identity.matches(/^[a-f0-9]{64}$/)',
          or(identityAt(paths) + ' === $identity', identityAt(gramAfter) + ' === $identity'),
          'newData.exists() === (' + identityAt(gramAfter) + ' === $identity)'),
        '.validate': 'newData.val() === true'
      }}}
    }
  };
}

function compose(input) {
  const rules = structuredClone(input);
  const products = rules.rules?.sisventas?.productos;
  const catalog = rules.rules?.[PUBLIC_CATALOG];
  const publicNamespace = lane('public').root.split('/')[0];
  if (!products || !catalog || ['sv_product_picker_search', publicNamespace].some(key => Object.hasOwn(rules.rules, key))) throw Error('Base de Rules no reconocida.');
  const append = (node, rule) => {
    const current = node['.read'];
    if (current !== undefined && typeof current !== 'boolean' && typeof current !== 'string') throw Error('Regla de lectura inválida.');
    node['.read'] = current === undefined || current === false ? rule : or(String(current), rule);
  };
  function source(node, name, allowedLanes, pointPhase) {
    const wildcard = Object.keys(node).filter(key => key.startsWith('$'));
    if (wildcard.length !== 1) throw Error('Se esperaba una variable de producto.');
    append(node[wildcard[0]], and(selector, oneOf(claim('lane'), allowedLanes), phase(pointPhase),
      claim('productKey') + ' === ' + wildcard[0], sku(wildcard[0])));
    append(node, and(selector, claim('lane') + " === '" + name + "'", phase('bootstrap'),
      'query.orderByKey === true', 'query.limitToFirst >= 1', 'query.limitToFirst <= 50'));
  }
  source(products, 'internal', ['internal','public'], 'source');
  source(catalog, 'public', ['public'], 'public-source');
  rules.rules.sv_product_picker_search = subtree();
  rules.rules[publicNamespace] = subtree('public');
  return rules;
}

module.exports = { subtree, compose };
