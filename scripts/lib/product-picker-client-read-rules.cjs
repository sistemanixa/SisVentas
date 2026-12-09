'use strict';

const { compose } = require('./product-picker-projector-rules.cjs');

const internalRoles = ['admin', 'administrativo', 'vendedor', 'tecnico_vendedor', 'tecnico'];
const productModules = ['productos', 'venta', 'presupuesto', 'ordentrabajo', 'kits', 'ordenes', 'balancecompra', 'actualizadorprecios'];
const profile = "root.child('sv_chat_roles').child(auth.uid)";
const role = profile + ".child('rol').val()";
const and = (...clauses) => clauses.map(value => '(' + value + ')').join(' && ');
const or = (...clauses) => clauses.map(value => '(' + value + ')').join(' || ');
const roleAllowed = roles => or(...roles.map(value => role + " === '" + value + "'"));
const bounded = max => and('query.orderByKey === true', 'query.limitToFirst >= 1', 'query.limitToFirst <= ' + max);
const key = name => name + ".matches(/^[A-Za-z0-9_-]{1,128}$/) && " +
  name + " !== 'constructor' && " + name + " !== 'prototype' && " + name + " !== '__proto__'";
const reset = "root.child('sv_access_resets').child(auth.uid)";
const currentSession = and('auth != null', profile + ".child('activo').val() === true",
  'auth.token.svPasswordChangeRequired !== true', reset + ".child('required').val() !== true",
  or('!' + reset + ".child('version').exists()", 'auth.token.svAccessVersion === ' + reset + ".child('version').val()"));

const paraguayRoles = roleAllowed(['compras_paraguay', 'distribuidora']);
const permissions = "root.child('sv_permisos').child(" + role + ")";
const permissionIndex = permissions + ".child('indiceVersion').val() === 2";
const permissionRevision = permissions + ".child('indiceRevision')";
const configured = and(permissionIndex, permissionRevision + '.isNumber()', permissionRevision + '.val() % 1 === 0',
  permissionRevision + '.val() >= 0', permissionRevision + '.val() <= 9007199254740991');
const enabledModule = module => permissions + ".child('indiceModulos/" + module + "').val() === true";
const internalAuthority = and(roleAllowed(internalRoles), configured, or(...productModules.map(enabledModule)));
const customDistribuidora = permissions + ".child('distribuidora').val() === true";
const publicAuthority = or(roleAllowed(['admin']), paraguayRoles,
  and(customDistribuidora, permissions + ".child('acciones/distribuidora/comprobantes').val() === true"),
  and(customDistribuidora, configured, enabledModule('distribuidora')));

function addRead(node, rule) {
  const before = node['.read'];
  if (before !== undefined && typeof before !== 'boolean' && typeof before !== 'string') {
    throw new TypeError('Regla de lectura anterior inválida.');
  }
  node['.read'] = before ? or(String(before), rule) : rule;
}

function touchIndex(root, authority) {
  const version = root.v1;
  const allowed = and(currentSession, authority);
  const add = (node, rule) => addRead(node, rule);
  add(version.config, allowed);
  add(version.rows, and(allowed, bounded(25)));
  add(version.rows.$key, and(allowed, key('$key')));
  add(version.grams.$gram, and(allowed, '$gram.matches(/^([a-f0-9]{2}){3,12}$/)', bounded(52)));
  add(version.identities.$identity, and(allowed, '$identity.matches(/^[a-f0-9]{64}$/)', bounded(3)));
}

function composeClientReads(input) {
  const output = compose(input);
  touchIndex(output.rules.sv_product_picker_search, internalAuthority);
  touchIndex(output.rules.sv_product_picker_public_search, publicAuthority);
  const products = output.rules.sisventas.productos;
  const skus = Object.keys(products).filter(name => name.startsWith('$'));
  if (skus.length !== 1) throw new TypeError('Falta la autoridad puntual de productos.');
  addRead(products[skus[0]], and(currentSession, paraguayRoles, key(skus[0]),
    "data.child('categoria').val() === 'COMPRAS PARAGUAY'"));
  return output;
}

module.exports = { composeClientReads };
