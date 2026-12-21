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

  if (saleKey !== null && !orderKeys.length && !agendaKeys.length && !hints.otKey &&
      !claim.otId && !claim.otNumero) {
    requireKey(saleKey);
    assertOriginal(sale, saleKey);
    assertReference(claim, saleFields, saleKey);
    assertReference(sale, claimFields, claimKey);
    if (sale.origen === 'reclamo' && !readReference(sale, otFields) && !sale.otId && !sale.otNumero) return;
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

const formerLinks = [
  ...saleFields, ...otFields, 'venta', 'ventaId', 'ventaNumero', 'otId', 'otNumero',
  'generacionOTPendiente', 'generacionOTError', 'generacionOTFalloEn'
];


const detachedOTFields = [
  ...otFields, 'otId', 'otNumero', 'ot', 'ordenTrabajoId', 'ordenTrabajoKey', 'ordenTrabajoFbKey',
  'generacionOTPendiente', 'generacionOTError', 'generacionOTFalloEn'
];

function afterDetach(record, fields) {
  const next = structuredClone(record);
  delete next.fbKey;
  for (const field of fields) delete next[field];
  return next;
}

function detachClaimChild(graph, kind, {uid, name, at, evidenciaOTRetirada}) {
  assertClaimCascade(graph);
  const {claimKey, claim, saleKey, sale, orders} = graph;
  if (!saleKey || !['ot','sale'].includes(kind) || kind === 'ot' && Object.keys(orders).length !== 1) {
    reject('SV_CLAIM_DELETE_LINK', 'El vínculo del registro seleccionado cambió.');
  }
  const retained = afterDetach(claim, kind === 'ot' ? detachedOTFields : [...formerLinks, ...detachedOTFields]);
  if (retained.estado === 'ot_activa') retained.estado = 'visita';
  appendClaimHistory(retained, {
    texto: kind === 'ot' ? 'OT retirada del reclamo' : 'Venta y vínculos retirados del reclamo',
    autor: name || 'Administrador', actorUid: uid, ts: at,
    ...(evidenciaOTRetirada?{evidenciaOTRetirada}:{} )
  });
  const patch = {['sisventas/reclamos/' + claimKey]:retained};
  if (kind === 'ot') patch['sisventas/ventas/' + saleKey] = afterDetach(sale, detachedOTFields);
  return patch;
}

function checkClaimOnlyScope(graph, deletionPatch) {
  assertClaimCascade(graph);
  const {claimKey, saleKey, orders, agenda} = graph;
  const claimPath = 'sisventas/reclamos/' + claimKey;
  const allowed = new Set([claimPath,
    ...(saleKey === null ? [] : ['sisventas/ventas/' + saleKey]),
    ...Object.keys(orders).map(key => 'sisventas/ordenes_trabajo/' + key),
    ...Object.keys(agenda).map(key => 'sisventas/agenda/' + key)
  ]);
  if (!deletionPatch || typeof deletionPatch !== 'object' || Array.isArray(deletionPatch) ||
      Object.keys(deletionPatch).length !== allowed.size ||
      Object.entries(deletionPatch).some(([path, value]) => !allowed.has(path) || value !== null)) {
    reject('SV_CLAIM_CLOSE_SCOPE', 'Los derivados tienen otros movimientos o vínculos. No se modificó el reclamo.');
  }

}

function preserveUnresolvedClaim(graph, deletionPatch, {uid, name, at} = {}) {
  assertClaimCascade(graph);
  const {claim, claimKey, saleKey, orders, agenda} = graph;
  if (claim.resuelto === true || (claim.estado === 'cerrado' && claim.resolucion !== 'sin_resolver')) {
    reject('SV_CLAIM_CLOSE_STATE', 'El reclamo ya tiene otra resolución registrada.');
  }
  if (typeof uid !== 'string' || !uid || !Number.isSafeInteger(at) || at <= 0) {
    reject('SV_CLAIM_CLOSE_SOURCE', 'Falta verificar la autoría o fecha del cierre.');
  }
  checkClaimOnlyScope(graph, deletionPatch);
  const claimPath = 'sisventas/reclamos/' + claimKey;
  const retained = structuredClone(claim);
  // The technical key comes from the path and is not part of the persisted row.
  delete retained.fbKey;
  for (const field of formerLinks) delete retained[field];
  const wasClosed = retained.estado === 'cerrado';
  Object.assign(retained, {estado:'cerrado', resolucion:'sin_resolver', resuelto:false});
  if (!wasClosed || !retained.cerradoEn) retained.cerradoEn = at;

  const event = {
    texto: saleKey !== null
      ? (wasClosed ? 'Venta y OT retiradas del reclamo cerrado sin resolver' : 'Reclamo cerrado sin resolver. Se retiraron la venta y la OT generadas.')
      : 'Reclamo cerrado sin resolver',
    autor: typeof name === 'string' && name.trim() ? name.trim() : 'Administrador',
    actorUid: uid,
    ts: at
  };
  appendClaimHistory(retained, event);
  return {...deletionPatch, [claimPath]:retained};
}

function appendClaimHistory(retained, event) {
  const history = retained.historial ?? [];
  if (Array.isArray(history)) retained.historial = [...history, event];
  else {
    const keys = typeof history === 'object' ? Object.keys(history) : [];
    if (!keys.length || keys.some(key => !/^(0|[1-9][0-9]{0,8})$/.test(key))) {
      reject('SV_CLAIM_CLOSE_HISTORY', 'El historial del reclamo requiere revisión antes de cerrar.');
    }
    retained.historial = {...history, [Math.max(...keys.map(Number)) + 1]:event};
  }
}

// Inputs supplied by the service after identity, access revision and module checks.
// This action never confers permission to delete arbitrary sales or orders.
function requireSupportAction(profile, permissions, action) {
  const role = profile?.rol;
  const configured = permissions?.acciones?.soporte?.[action];
  if (!['resolver','eliminar'].includes(action) || profile?.activo !== true ||
      !['admin','administrativo'].includes(role) || permissions?.indiceVersion !== 2 ||
      permissions.indiceModulos?.soporte !== true ||
      Object.values(permissions.bloqueados || {}).includes('soporte') ||
      !(configured === true || (configured === undefined && role === 'admin'))) {
    reject('SV_SUPPORT_ACTION_DENIED', 'No tenés permiso para esta acción de Reclamos.', 403);
  }
}

// Only accepts the exact cascade already checked by the financial planner.
// Keep the original OT and agenda as documentary records. Never apply the input patch.
function planUnresolvedKeepingOT(graph, deletionPatch, audit) {
  requireSupportAction(audit?.profile, audit?.permissions, 'resolver');
  const {claim, claimKey, saleKey, orders} = graph;
  if (claim.estado === 'cerrado' || claim.generacionOTPendiente) {
    reject('SV_CLAIM_CLOSE_STATE', 'Revisá el estado del reclamo antes de cerrar.');
  }
  const claimPath = 'sisventas/reclamos/' + claimKey;
  const retained = preserveUnresolvedClaim(graph, deletionPatch, audit)[claimPath];
  for (const order of Object.values(orders)) {
    require('./sale-delete-activity').assertNoPhysicalOT(order, {allowDocumentary:true});
  }
  for (const field of [...otFields, 'otId', 'otNumero']) {
    if (claim[field] != null) retained[field] = claim[field];
  }
  const entries = Object.values(retained.historial);
  const event = entries[entries.length - 1];
  event.autor = audit.name?.trim() || audit.uid;
  const patch = {[claimPath]:retained};
  if (saleKey !== null) {
    event.texto = 'Reclamo cerrado sin resolver. Se retiró la venta generada.';
    event.ventaRetiradaKey = saleKey;
    patch['sisventas/ventas/' + saleKey] = null;
  }
  return patch;
}

module.exports = {checkClaimOnlyScope, requireSupportAction, planUnresolvedKeepingOT, assertClaimDeletePermission, assertGeneratedClaimGraph, readClaimDeleteTargets, assertClaimCascade, preserveUnresolvedClaim, detachClaimChild};
