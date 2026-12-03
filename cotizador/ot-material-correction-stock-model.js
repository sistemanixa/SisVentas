'use strict';

// Pure server planner. The caller supplies fresh originals and an authoritative
// heldByOthers value, then commits both products, the sale and the OT together.
// A correction is a reversal of an erroneous registration, not a physical return.
const crypto = require('node:crypto');
const Money = require('./commercial-models/commercial-money.v1.js');
const Physical = require('./ot-physical-confirmation-model');
const State = require('./ot-material-state');

const add = (...values) => Money.quantitySum(values);
const clone = value => structuredClone(value);
const fail = message => Object.assign(Error(message), {statusCode:409, code:'SV_OT_MATERIAL_CORRECTION_STOCK'});
const canonical = value => value == null ? 'null' : Array.isArray(value)
  ? '[' + value.map(canonical).join(',') + ']'
  : typeof value === 'object'
    ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
    : JSON.stringify(value);
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');
const isKey = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && !['__proto__','constructor','prototype'].includes(value);
function key(value) {if (!isKey(value)) throw fail('La identidad del movimiento requiere revisión.');return value;}
function qty(value) {if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw fail('Hay cantidades de stock inválidas.');return add(value);}
function object(value) {if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value))) throw fail('El inventario requiere revisión.');return value;}
function assertLedger(inv) {
  object(inv);for (const field of ['general','reservado','consumido']) qty(inv[field]);
  const assigned = object(inv.asignaciones || {}), receipts = object(inv.rendicionesOT || {});
  let reserved = 0, consumed = 0, receiptReserved = 0, receiptConsumed = 0;
  const totals = new Map();
  for (const [id,row] of Object.entries(assigned)) {
    key(id);object(row);reserved = add(reserved,qty(row.reservado ?? 0));consumed = add(consumed,qty(row.consumido ?? 0));
  }
  for (const [id,row] of Object.entries(receipts)) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw fail('El recibo de stock es inválido.');
    object(row);key(row.ot);key(row.venta);
    if (!Number.isSafeInteger(row.revision) || row.revision < 1 || add(qty(row.deReserva),qty(row.deGeneral)) !== qty(row.instalada)) throw fail('El origen del consumo no coincide con su recibo.');
    const own = totals.get(row.venta) || {reserved:0, consumed:0};
    own.reserved = add(own.reserved,qty(row.enReserva ?? 0));own.consumed = add(own.consumed,row.instalada);totals.set(row.venta,own);
    receiptReserved = add(receiptReserved,qty(row.enReserva ?? 0));receiptConsumed = add(receiptConsumed,row.instalada);
  }
  if (reserved > inv.reservado || consumed > inv.consumido || receiptReserved > inv.reservado || receiptConsumed > inv.consumido) throw fail('Las reservas y consumos no tienen respaldo en el inventario.');
  for (const [id,total] of totals) if (!assigned[id] || total.reserved > qty(assigned[id].reservado ?? 0) || total.consumed > qty(assigned[id].consumido ?? 0)) throw fail('El recibo excede la asignación de su venta.');
  for (const name of ['confirmacionesOT','regularizacionesOT','correccionesOT']) if (inv[name] != null) object(inv[name]);
}

function state(before) {
  object(before);
  const quantity = qty(before.vendida ?? before.qty ?? before.cantidad), delivered = qty(before.entregada), installed = qty(before.instalada);
  if (['vendida','qty','cantidad'].some(field=>Object.hasOwn(before,field)&&before[field]!==quantity) || Object.hasOwn(before,'cantidadInstalada')&&before.cantidadInstalada!==installed) throw fail('Las cantidades originales de la fila no coinciden.');
  if (!quantity || delivered !== quantity || before.custodiaActiva !== true || before.stockPendiente === true) throw fail('La entrega de este producto necesita una cantidad completa y verificada antes de corregirlo.');
  for (const field of ['devuelta','devueltaPendiente','danada','faltante']) if (qty(before[field] ?? 0) !== 0) throw fail('El producto tiene devoluciones o incidencias. Revisá esas cantidades antes de reemplazarlo.');
  const technician = qty(before.enTecnico ?? 0);
  if (installed === quantity && technician === 0) return {quantity, delivered, installed, technician, kind:'installation'};
  if (installed === 0 && [0,quantity].includes(technician)) return {quantity, delivered, installed, technician, kind:'delivery'};
  throw fail('La fila combina distintas situaciones de entrega o instalación. Revisá su rendición antes de corregirla.');
}

function sourceProof(inv,c,classification) {
  const receiptId = c.beforeRow.stockRegistro, receipt = inv.rendicionesOT?.[receiptId];
  if (!/^[a-f0-9]{64}$/.test(receiptId || '') || !receipt || receipt.revision !== c.beforeRow.stockRevision ||
      receipt.ot !== c.otKey || receipt.venta !== c.saleKey || receipt.instalada !== classification.installed ||
      qty(receipt.enReserva ?? 0) !== add(classification.delivered,-classification.installed) || qty(receipt.recibidas ?? 0) !== 0 ||
      !State.receiptBoundToRow({otKey:c.otKey,rowKey:c.rowKey,productKey:c.oldProductKey,allocation:c.saleKey,row:c.beforeRow,receipt:receiptId,entry:receipt})) {
    throw fail('No coincide el recibo de stock de este renglón.');
  }
  const legacy = receipt.fila === undefined && State.legacyReceiptIdentity({otKey:c.otKey,rowKey:c.rowKey,productKey:c.oldProductKey,row:c.beforeRow}) === receiptId;
  if (receipt.fila === undefined && !legacy) throw fail('El recibo histórico no identifica de forma exacta este renglón.');
  for (const [id,other] of Object.entries(inv.rendicionesOT || {})) if (id !== receiptId && other.ot === c.otKey && other.venta === c.saleKey && other.fila === c.rowKey && add(qty(other.instalada),qty(other.enReserva ?? 0)) > 0) throw fail('Hay más de un recibo activo para este renglón.');
  const revisions = new Set(), confirmations = [];let regularized = 0;
  for (const [operation,entries] of Object.entries(inv.confirmacionesOT || {})) {
    key(operation);if (!entries || typeof entries !== 'object') throw fail('El historial de stock es inválido.');
    for (const [rowKey,audit] of Object.entries(entries)) {
      if (audit == null && Array.isArray(entries)) continue;
      if (audit?.receipt !== receiptId) continue;
      if (!audit || audit.ot !== c.otKey || audit.venta !== c.saleKey || audit.producto !== c.oldProductKey || audit.fila !== c.rowKey ||
          !['delivery','installation'].includes(audit.kind) || audit.stockDiscrepancy || !/^[a-f0-9]{64}$/.test(audit.signature || '') ||
          !Number.isSafeInteger(audit.revision) || audit.revision < 1 || audit.revision > receipt.revision || revisions.has(audit.revision)) {
        throw fail('El historial de confirmaciones de este renglón requiere revisión.');
      }
      const amount = qty(audit.regularization), mirror = inv.regularizacionesOT?.[operation]?.[rowKey];
      if (amount > 0 && canonical(mirror) !== canonical(audit) || mirror != null && canonical(mirror) !== canonical(audit)) throw fail('La regularización original no tiene un respaldo exacto.');
      revisions.add(audit.revision);regularized = add(regularized,amount);confirmations.push({operation,rowKey,revision:audit.revision,signature:audit.signature,regularization:amount});
    }
  }
  for (let revision = legacy ? 2 : 1; revision <= receipt.revision; revision++) if (!revisions.has(revision)) throw fail('Falta una confirmación original de stock.');
  for (const [operation,entries] of Object.entries(inv.regularizacionesOT || {})) for (const [rowKey,audit] of Object.entries(entries || {})) if (audit?.receipt === receiptId && canonical(audit) !== canonical(inv.confirmacionesOT?.[operation]?.[rowKey])) throw fail('Hay una regularización sin confirmación original.');
  if (legacy && revisions.has(1)) throw fail('El origen histórico del recibo es contradictorio.');
  if (regularized > classification.delivered) throw fail('La regularización original supera las unidades registradas.');
  return {receiptId,receipt:clone(receipt),legacy,regularized,confirmations};
}

function replay(c,signature,inventories) {
  const audit = inventories[c.oldProductKey]?.correccionesOT?.[c.operationId];
  if (!audit) return null;
  if (audit.schema !== 1 || audit.signature !== signature || audit.ot !== c.otKey || audit.venta !== c.saleKey || audit.fila !== c.rowKey ||
      canonical(inventories[c.newProductKey]?.correccionesOT?.[c.operationId]) !== canonical(audit) ||
      canonical(inventories[c.newProductKey]?.rendicionesOT?.[audit.receiptAfter]) !== canonical(audit.receiptAfterSnapshot)) throw fail('Este intento ya corresponde a otra corrección o cambió su stock.');
  return {inventoryChanges:clone(inventories),rowStock:clone(audit.rowStock),audit:clone(audit),replayed:true};
}

function plan(command) {
  const c = command || {}, actor = c.actor || {};
  if (actor.role !== 'admin' || actor.allowed !== true || actor.active === false || actor.viewAs === true) throw fail('Sólo el administrador puede corregir productos entregados o instalados.');
  key(actor.uid);for (const field of ['oldProductKey','newProductKey','otKey','saleKey','operationId']) key(c[field]);
  if (!/^(0|[1-9][0-9]*)$/.test(c.rowKey || '') || !Number.isSafeInteger(c.at) || c.at <= 0 || qty(c.targetQty) <= 0) throw fail('La fila o la cantidad corregida no son válidas.');
  const held = c.heldByOthers;
  let heldBefore,heldAfter;
  if (held && typeof held === 'object' && !Array.isArray(held)) {
    const products=new Set([c.oldProductKey,c.newProductKey]);
    if (Object.keys(held).some(id=>!products.has(id)) || [...products].some(id=>!Object.hasOwn(held,id))) throw fail('Falta comprobar la custodia de ambos productos.');
    heldBefore=qty(held[c.oldProductKey]);heldAfter=qty(held[c.newProductKey]);
  } else {
    if (c.oldProductKey !== c.newProductKey) throw fail('Falta comprobar la custodia de ambos productos.');
    heldBefore=heldAfter=qty(held);
  }
  const classification = state(c.beforeRow);
  if (c.beforeRow.productoKey != null && c.beforeRow.productoKey !== c.oldProductKey || c.beforeRow.destinoVenta != null && c.beforeRow.destinoVenta !== 'original' || c.beforeRow.ventaDestinoFbKey != null && c.beforeRow.ventaDestinoFbKey !== c.saleKey) throw fail('El producto o destino original no coincide.');
  const inventories = Object.fromEntries([...new Set([c.oldProductKey,c.newProductKey])].map(id => [id,clone(c.inventories?.[id] ?? {general:0,reservado:0,consumido:0,asignaciones:{}})]));
  for (const inv of Object.values(inventories)) assertLedger(inv);
  const signature = hash([c.otKey,c.saleKey,c.rowKey,c.oldProductKey,c.newProductKey,c.beforeRow,c.targetQty,actor.uid]);
  const repeated = replay(c,signature,inventories);if (repeated) return repeated;
  for (const inv of Object.values(inventories)) if (inv.correccionesOT?.[c.operationId] || inv.confirmacionesOT?.[c.operationId] || inv.regularizacionesOT?.[c.operationId]) throw fail('El identificador del intento ya está utilizado.');
  const original = inventories[c.oldProductKey], proof = sourceProof(original,c,classification);
  const own = original.asignaciones?.[c.saleKey], reserved = qty(proof.receipt.enReserva ?? 0), installed = classification.installed;
  if (!own || qty(own.consumido ?? 0) < installed || qty(own.reservado ?? 0) < add(reserved,heldBefore) || original.consumido < installed || original.reservado < reserved) throw fail('El movimiento original no está respaldado por su asignación y las otras custodias.');
  original.general = add(original.general,installed,reserved,-proof.regularized);
  original.reservado = add(original.reservado,-reserved);original.consumido = add(original.consumido,-installed);
  own.reservado = add(qty(own.reservado ?? 0),-reserved);own.consumido = add(qty(own.consumido ?? 0),-installed);
  delete original.rendicionesOT[proof.receiptId];assertLedger(original);
  const nextReceipt = hash(['ot-material-correction',c.otKey,c.saleKey,c.rowKey,c.newProductKey,c.operationId]);
  if (inventories[c.newProductKey].rendicionesOT?.[nextReceipt]) throw fail('El recibo corregido ya existe.');
  const input = inventories[c.newProductKey], rawConfirmations = clone(input.confirmacionesOT || {}), rawRegularizations = clone(input.regularizacionesOT || {});
  // The corrected row has no reservation after its own receipt was reversed.
  // Every reservation still present belongs to another existing sale line,
  // including planned rows that have not yet become physical custody.
  const protectedReserve=qty(input.asignaciones?.[c.saleKey]?.reservado ?? 0);
  if (heldAfter>protectedReserve) throw fail('La custodia de otros renglones no tiene reserva suficiente.');
  let result;
  try {
    result = Physical.confirm({kind:classification.kind,inventory:input,productKey:c.newProductKey,otKey:c.otKey,rowKey:c.rowKey,allocation:c.saleKey,
      beforeDelivered:classification.kind === 'installation' ? c.targetQty : 0,targetDelivered:c.targetQty,beforeInstalled:0,targetInstalled:classification.kind === 'installation' ? c.targetQty : 0,
      returned:0,heldByOthers:protectedReserve,receipt:nextReceipt,revision:0,actor,operationId:c.operationId,at:c.at});
  } catch (error) {throw fail(error.message);}
  // Physical.confirm normalizes numeric legacy audit arrays for validation.
  // Retain unrelated stored representations exactly in this correction patch.
  result.inventory.confirmacionesOT = {...rawConfirmations,[c.operationId]:result.inventory.confirmacionesOT[c.operationId]};
  if (result.inventory.regularizacionesOT?.[c.operationId]) result.inventory.regularizacionesOT = {...rawRegularizations,[c.operationId]:result.inventory.regularizacionesOT[c.operationId]};
  else if (input.regularizacionesOT !== undefined) result.inventory.regularizacionesOT = rawRegularizations;
  else delete result.inventory.regularizacionesOT;
  inventories[c.newProductKey] = result.inventory;
  const rowStock = {entregada:c.targetQty,instalada:classification.kind === 'installation' ? c.targetQty : 0,
    enTecnico:classification.technician > 0 ? c.targetQty : 0,devuelta:0,devueltaPendiente:0,danada:0,faltante:0,
    custodiaActiva:true,custodiaClasificada:classification.kind === 'installation' || classification.technician > 0,
    stockRegistro:result.receipt,stockRevision:result.revision,stockPendiente:false};
  if (Object.hasOwn(c.beforeRow,'cantidadInstalada')) rowStock.cantidadInstalada = rowStock.instalada;
  const audit = {schema:1,signature,ot:c.otKey,venta:c.saleKey,fila:c.rowKey,autor:actor.uid,nombre:String(actor.name || ''),fecha:c.at,
    productBefore:c.oldProductKey,productAfter:c.newProductKey,quantityBefore:classification.quantity,quantityAfter:c.targetQty,
    receiptBefore:proof.receiptId,receiptBeforeSnapshot:proof.receipt,legacy:proof.legacy,confirmations:proof.confirmations,
    reversedRegularization:proof.regularized,releasedReal:add(installed,reserved,-proof.regularized),
    receiptAfter:result.receipt,receiptAfterSnapshot:clone(result.inventory.rendicionesOT[result.receipt]),newRegularization:result.regularization,rowStock:clone(rowStock)};
  for (const inv of Object.values(inventories)) {inv.correccionesOT ??= {};inv.correccionesOT[c.operationId] = clone(audit);assertLedger(inv);}
  return {inventoryChanges:inventories,rowStock,audit,replayed:false};
}

module.exports = Object.freeze({plan});
