'use strict';

const { digest } = require('./labor-guard');
const { closed } = require('./ot-lifecycle-model');
const RecordLists = require('./record-list-model');

const OPERATION = 'ot-installed-product-correction';
const otRoot = 'sisventas/ordenes_trabajo/';
const saleRoot = 'sisventas/ventas/';
const inventoryRoot = 'sisventas/inventario_operativo/';
const saleFields = ['audit', 'descuento', 'items', 'iva', 'subtotal', 'total'];
const issued = new WeakMap();
const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) &&
  !['constructor', 'prototype', '__proto__'].includes(value);
const error = (statusCode, message, code) => Object.assign(Error(message), { statusCode, code });
function cleanInventory(value) {
  const clean = structuredClone(value);
  delete clean._svReadRevision;
  delete clean._svReadOperation;
  return clean;
}
const forbidden = () => error(403, 'No tenés permiso para corregir un producto instalado.', 'SV_OT_INSTALLED_PRODUCT_FORBIDDEN');

async function authority(read, identity) {
  if (!key(identity?.uid) || identity.claims?.uid !== identity.uid) throw forbidden();
  const [profile, permissions, reset] = await Promise.all([
    read('sv_chat_roles/' + identity.uid),
    read('sv_permisos/admin'),
    read('sv_access_resets/' + identity.uid)
  ]);
  const blocked = Object.values(permissions?.bloqueados || {});
  const permits = value => value === undefined || value === true;
  if (profile?.activo !== true || profile.rol !== 'admin' || permissions?.indiceVersion !== 2 ||
      !Number.isSafeInteger(permissions.indiceRevision) ||
      ['ordentrabajo', 'venta'].some(module => permissions.indiceModulos?.[module] !== true || blocked.includes(module)) ||
      !permits(permissions.acciones?.ot?.corregirMateriales) || !permits(permissions.acciones?.ventas?.editar) ||
      identity.claims.svPasswordChangeRequired === true || reset?.required === true ||
      (reset?.version != null && reset.version !== identity.claims.svAccessVersion)) throw forbidden();
  return { revision: permissions.indiceRevision, hash: digest({ profile, permissions, reset }) };
}

function issue({ actor, lease, otKey, saleKey, oldProductKey, newProductKey, rowIndex, permission,
  patch, ot, sale, stockBefore }) {
  const required = [otRoot + otKey + '/materiales', otRoot + otKey + '/audit',
    ...saleFields.map(field => saleRoot + saleKey + '/' + field),
    ...Array.from(new Set([oldProductKey, newProductKey]), product => inventoryRoot + product)];
  if (actor.operation !== OPERATION || actor.mode !== 'user' || actor.uid !== lease.actorUid ||
      actor.opId !== lease.opId || ![otKey, saleKey, oldProductKey, newProductKey].every(key) ||
      !Number.isSafeInteger(rowIndex) || rowIndex < 0 || !closed(ot) || ot.ventaFbKey !== saleKey ||
      Object.keys(patch).length !== required.length || required.some(path => !Object.hasOwn(patch, path))) {
    throw forbidden();
  }
  const capability = Object.freeze({});
  const hashes = new Map(required.map(path => [path, digest(patch[path])]));
  const originals = new Map([[otRoot + otKey, digest(ot)], [saleRoot + saleKey, digest(sale)],
    ...Array.from(new Set([oldProductKey, newProductKey]), product =>
      [inventoryRoot + product, digest(stockBefore[product])])]);
  const inventoryHashes = new Map(required.filter(path => path.startsWith(inventoryRoot))
    .map(path => [path, digest(cleanInventory(patch[path]))]));
  const orderPath = otRoot + otKey;
  const updatedOrder = { ...ot, materiales: patch[orderPath + '/materiales'], audit: patch[orderPath + '/audit'] };
  const projectedOrder = RecordLists.plan(orderPath, ot, updatedOrder, actor.opId)[orderPath];
  issued.set(capability, { inventoryHashes, projectedOrderHash: digest(projectedOrder), uid: actor.uid, id: actor.opId, fence: lease.fence, otKey,
    saleKey, oldProductKey, newProductKey, rowIndex, permission, hashes, originals });
  return capability;
}

function evidence(actor, lease) {
  const proof = issued.get(actor?.otInstalledProduct);
  return proof && actor.operation === OPERATION && actor.mode === 'user' &&
    actor.uid === lease.actorUid && actor.uid === proof.uid && actor.opId === lease.opId &&
    actor.opId === proof.id && lease.fence === proof.fence ? proof : null;
}

function validBusinessPatch(actor, lease, patch) {
  const proof = evidence(actor, lease);
  return !!proof && Object.keys(patch).length === proof.hashes.size &&
    Array.from(proof.hashes).every(([path, hash]) => Object.hasOwn(patch, path) && digest(patch[path]) === hash);
}

function correctedOT({ actor, lease, patch, path, before }) {
  const proof = evidence(actor, lease);
  return !!proof && path === otRoot + proof.otKey && proof.originals.get(path) === digest(before) &&
    validBusinessPatch(actor, lease, patch);
}

async function commitClaims({ actor, lease, patch, read }) {
  const proof = evidence(actor, lease);
  if (!proof) throw forbidden();
  const orderPath = otRoot + proof.otKey;
  const projectedOrder = Object.hasOwn(patch, orderPath);
  if (projectedOrder && digest(patch[orderPath]) !== proof.projectedOrderHash) throw forbidden();
  for (const [path, hash] of proof.hashes) {
    if (projectedOrder && path.startsWith(orderPath + '/')) {
      if (Object.hasOwn(patch, path)) throw forbidden();
      continue;
    }
    if (!Object.hasOwn(patch, path)) throw forbidden();
    const value = patch[path];
    const expected = path.startsWith(inventoryRoot) ? proof.inventoryHashes.get(path) : hash;
    const actual = path.startsWith(inventoryRoot) ? digest(cleanInventory(value)) : digest(value);
    if (actual !== expected) throw forbidden();
  }
  for (const path of Object.keys(patch)) {
    if (![otRoot, saleRoot, inventoryRoot].some(root => path.startsWith(root)) || proof.hashes.has(path) || path === orderPath && projectedOrder) continue;
    const coordinates = [otRoot + proof.otKey, saleRoot + proof.saleKey];
    if (!coordinates.some(base => ['_svReadRevision', '_svReadOperation', '_svListRevision']
      .some(field => path === base + '/' + field))) throw forbidden();
  }
  const receipt = patch['sv_labor_receipts/' + proof.id];
  if (receipt?.result?.otKey !== proof.otKey || receipt.result.ventaKey !== proof.saleKey ||
      receipt.result.rowIndex !== proof.rowIndex || receipt.result.committed !== true) throw forbidden();
  const [fresh, ...originals] = await Promise.all([authority(read, actor),
    ...Array.from(proof.originals.keys(), read)]);
  if (fresh.hash !== proof.permission.hash || !Array.from(proof.originals.values())
    .every((hash, index) => hash === digest(originals[index]))) {
    throw error(409, 'La OT, la venta, el stock o los permisos cambiaron. Volvé a abrir la OT.', 'SV_CAS_CONFLICT');
  }
  return { svOTInstalledProductVersion: 1,
    svOTInstalledProductOT: proof.otKey, svOTInstalledProductSale: proof.saleKey,
    svOTInstalledProductOld: proof.oldProductKey, svOTInstalledProductNew: proof.newProductKey,
    svOTInstalledProductPermissionRevision: proof.permission.revision,
    svOTDeliveryCommitVersion: 1, svOTDeliveryUnchanged: false, svOTDeliveryHistoricalVerified: false };
}

module.exports = { OPERATION, authority, correctedOT, commitClaims, issue, key };
