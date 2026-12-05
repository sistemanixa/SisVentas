'use strict';

const Split = require('./commercial-models/purchase-split-model.v1');
const Graph = require('./sale-delete-target-index');
const LIST = 'sisventas/listas_materiales/';
const REVISION = Graph.ROOT + '/coverage/revision';
const key = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = () => Object.assign(Error('La compra conjunta necesita verificar sus preparaciones y órdenes antes de separarse.'), {
  code: 'SV_PURCHASE_SPLIT_REVIEW', statusCode: 409
});
const childPath = id => LIST + id;
const conditions = revision => [{ path: REVISION, present: true, value: revision }];
const record = (path, before, after) => ({ path, before: structuredClone(before), after: structuredClone(after) });

// The caller must take all originals and the bounded order queries under the
// current purchase fence. Only preparation records can enter this plan.
function plan({ jointKey, joint, children, stock, ordersByList, coverageRevision, operationId, stamp, actor }) {
  if (!key(jointKey) || !key(actor) || !Number.isSafeInteger(stamp) || stamp < 1 ||
      !Number.isSafeInteger(coverageRevision) || coverageRevision < 1 || !object(ordersByList)) throw fail();
  const intent = Split.plan({ jointKey, joint, children, operationId });
  const ids = Object.keys(children);
  if (ids.includes(jointKey) || joint.fbKey != null && joint.fbKey !== jointKey ||
      Object.keys(ordersByList).length !== ids.length + 1 ||
      [jointKey, ...ids].some(id => !Object.hasOwn(ordersByList, id) || !object(ordersByList[id]) ||
        Object.keys(ordersByList[id]).length)) throw fail();
  if (!object(joint.simuladorParaguay)) throw fail();
  // Realtime Database omits an empty list before the first simulation.
  const rows = Object.hasOwn(joint.simuladorParaguay, 'rows') ? joint.simuladorParaguay.rows : [];
  if (!Array.isArray(rows) || rows.some(row => !object(row) || !Object.hasOwn(children, row.sourceListId))) throw fail();
  if ([joint, ...Object.values(children)].some(row => row.recepcionPendiente || row.cancelacionPendiente ||
      row.generacionPendiente || row.exteriorCanceladoEn || row.preparacionExteriorEliminada ||
      Object.keys(row.ordenesIds || []).length)) throw fail();

  const afterJoint = { ...joint, estado: 'cancelada', desagrupada: true, splitManifest: intent.manifest };
  const origin = { ...afterJoint, _svReadRevision: intent.manifest.revision, _svReadOperation: operationId };
  const records = [record(childPath(jointKey), joint, afterJoint)];
  for (const id of ids) {
    const child = children[id];
    if (child.fbKey != null && child.fbKey !== id) throw fail();
    const next = { ...child, splitBase: intent.patches[childPath(id) + '/splitBase'] };
    delete next.compraConjuntaId;
    Split.resolve({ childKey: id, child: next, joint: origin });
    records.push(record(childPath(id), child, next));
  }
  if (intent.stockBase) {
    if (stock !== null || !key(intent.manifest.stockKey) || ids.includes(intent.manifest.stockKey)) throw fail();
    const stockKey = intent.manifest.stockKey;
    const next = {
      numero: stockKey, origen: 'stock_paraguay', cliente: 'Stock general', estado: 'preparacion',
      fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(stamp),
      ts: stamp, usuario: actor, splitBase: intent.stockBase
    };
    Split.resolve({ childKey: stockKey, child: { ...next, _svReadRevision: 1, _svReadOperation: operationId }, joint: origin });
    records.push(record(childPath(stockKey), null, next));
  }
  return { purpose: 'purchase-order', records, preconditions: conditions(coverageRevision) };
}

function materialize({ childKey, child, joint, expected, coverageRevision }) {
  if (!key(childKey) || !Number.isSafeInteger(coverageRevision) || coverageRevision < 1 ||
      !['preparacion', 'borrador'].includes(child?.estado) || child.compraConfirmacion ||
      child.stockExistenteReservado || child.recepcionPendiente || child.cancelacionPendiente ||
      child.aplicacionExteriorPendiente || child.cancelacionExteriorPendiente ||
      child.cancelacionExteriorBloqueo || Object.keys(child.ordenesIds || []).length) throw fail();
  const resolved = Split.consume(Split.resolve({ childKey, child, joint }));
  if (!Array.isArray(expected) || expected.length !== resolved.expected.length ||
      !resolved.expected.every((source, index) => {
        const input = expected[index];
        return input?.path === source.path && input.revision === source.revision && input.operation === source.operation;
      })) throw fail();
  try{require('./commercial-models/purchase-simulator-dto.v1').validate(resolved.value.simuladorParaguay);}
  catch(error){if(error?.code==='SV_PURCHASE_SIMULATOR_DTO')throw Object.assign(error,{statusCode:409});throw error;}
  delete resolved.value.splitBase;
  const parent = LIST + resolved.source.jointKey;
  return {
    purpose: 'purchase-order',
    records: [record(childPath(childKey), child, resolved.value)],
    preconditions: [
      ...conditions(coverageRevision),
      { path: parent + '/_svReadRevision', present: true, value: resolved.source.revision },
      { path: parent + '/_svReadOperation', present: true, value: resolved.source.operationId }
    ]
  };
}

module.exports = Object.freeze({ plan, materialize });
