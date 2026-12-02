'use strict';

const keyPattern = /^[^.#$\[\]/\x00-\x1f\x7f]{1,128}$/;
const saleFields = ['ventaFbKey', 'ventaKey'];
const otFields = ['otFbKey', 'otKey'];
const claimFields = ['reclamoFbKey', 'reclamoFBKey', 'reclamoKey'];

function reject(code, message, statusCode = 409) {
  throw Object.assign(new Error(message), {code, statusCode});
}

function requireKey(key) {
  if (typeof key !== 'string' || !keyPattern.test(key) || ['__proto__','prototype','constructor'].includes(key)) {
    reject('SV_CLAIM_DELETE_KEY', 'La referencia del reclamo o de un vínculo no es válida.');
  }
  return key;
}

function assertClaimDeletePermission({actor, grant, claim}) {
  // actor and grant must come from the server's verified identity and role.
  if (!actor || typeof actor.uid !== 'string' || !actor.uid || actor.viewing || actor.active !== true) {
    reject('SV_CLAIM_DELETE_DENIED', 'No tenés permiso para eliminar este reclamo.', 403);
  }
  if (grant === 'all' && actor.role === 'admin') return;
  if (grant === 'own' && claim?.creadorUid === actor.uid) return;
  reject('SV_CLAIM_DELETE_DENIED', 'No tenés permiso para eliminar este reclamo.', 403);
}

function assertReference(record, fields, expected) {
  const values = fields.map(field => record[field]).filter(value => value != null && value !== '');
  if (!values.length || values.some(value => value !== expected)) {
    reject('SV_CLAIM_DELETE_LINK', 'Los vínculos entre el reclamo, la venta y la OT requieren revisión.');
  }
}

function readReference(record, fields) {
  const values = fields.map(field => record[field]).filter(value => value != null && value !== '');
  if (!values.length) return null;
  const key = requireKey(values[0]);
  assertReference(record, fields, key);
  return key;
}

// Point-read hints only. A missing forward reference is not proof that there
// are no reverse links, particularly after interrupted generation.
function readClaimDeleteTargets(claim) {
  assertOriginal(claim);
  return {saleKey:readReference(claim, saleFields), otKey:readReference(claim, otFields)};
}

function assertOriginal(record, expectedKey) {
  if (!record || typeof record !== 'object' || Array.isArray(record) ||
      record._svListSummary || record._svPagedSummary ||
      (expectedKey !== undefined && record.fbKey != null && record.fbKey !== expectedKey)) {
    reject('SV_CLAIM_DELETE_SOURCE', 'Hace falta verificar el registro original antes de eliminar.');
  }
}

function assertGeneratedClaimGraph({claimKey, claim, saleKey, sale, otKey, ot}) {
  [claimKey, saleKey, otKey].forEach(requireKey);
  assertOriginal(claim, claimKey);
  assertOriginal(sale, saleKey);
  assertOriginal(ot, otKey);
  assertReference(claim, saleFields, saleKey);
  assertReference(claim, otFields, otKey);
  assertReference(sale, claimFields, claimKey);
  assertReference(ot, claimFields, claimKey);
  assertReference(ot, saleFields, saleKey);
  const saleOt = readReference(sale, otFields);
  if (saleOt !== null && saleOt !== otKey) reject('SV_CLAIM_DELETE_LINK', 'La venta apunta a otra OT.');
  if (sale.origen !== 'reclamo' || ot.origen !== 'reclamo') {
    reject('SV_CLAIM_DELETE_LINK', 'La venta y la OT deben haberse generado desde este reclamo.');
  }
}

// Call with the result of complete inverse discovery from native point reads
// and equality queries. This verifies relation identity, not query coverage,
// financial eligibility, OT activity or the atomic write.
function assertClaimCascade({claimKey, claim, saleKey, sale, orders, agenda}) {
  requireKey(claimKey);
  assertOriginal(claim, claimKey);
  const hints = readClaimDeleteTargets(claim);
  for (const rows of [orders, agenda]) {
    if (!rows || typeof rows !== 'object' || Array.isArray(rows)) {
      reject('SV_CLAIM_DELETE_SOURCE', 'Falta verificar todas las referencias del reclamo.');
    }
  }
  const orderKeys = Object.keys(orders);
  const agendaKeys = Object.keys(agenda);
  if (saleKey === null && sale === null && !orderKeys.length &&
      !agendaKeys.length && !hints.saleKey && !hints.otKey) {
    const legacyFields = ['ventaId', 'ventaNumero', 'otId', 'otNumero'];
    if (legacyFields.some(field => claim[field] != null && claim[field] !== '')) {
      reject('SV_CLAIM_DELETE_LINK', 'El reclamo conserva un número de venta u OT cuyo vínculo requiere revisión.');
    }
    return;
  }

  if (orderKeys.length !== 1) {
    reject('SV_CLAIM_DELETE_LINK', 'La OT generada por el reclamo falta o hay más de una posible referencia.');
  }
  const [otKey] = orderKeys;
  assertGeneratedClaimGraph({claimKey, claim, saleKey, sale, otKey, ot:orders[otKey]});

  // The normal Agenda entry is derived from the OT. An explicit event is
  // only owned by this cascade when it carries its own exact provenance.
  for (const agendaKey of agendaKeys) {
    requireKey(agendaKey);
    const event = agenda[agendaKey];
    assertOriginal(event, agendaKey);
    if (event.origen !== 'reclamo' || event.tipo !== 'reclamo') {
      reject('SV_CLAIM_DELETE_AGENDA', 'Hay un evento de Agenda vinculado cuya procedencia requiere revisión.');
    }
    assertReference(event, claimFields, claimKey);
    assertReference(event, [...otFields, 'ordenTrabajoKey', 'ordenTrabajoFbKey'], otKey);
    const eventSale = readReference(event, saleFields);
    if (eventSale !== null && eventSale !== saleKey) {
      reject('SV_CLAIM_DELETE_AGENDA', 'El evento de Agenda apunta a otra venta.');
    }
  }
}

module.exports = {assertClaimDeletePermission, assertGeneratedClaimGraph, readClaimDeleteTargets, assertClaimCascade};
