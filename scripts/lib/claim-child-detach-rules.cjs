'use strict';

// Offline composition for the existing automatic Agenda deletion grant.
function build(snapshot) {
  const next = structuredClone(snapshot);
  const leaf = next.rules?.sisventas?.agenda?.$record;
  const old = leaf?.['.write'];
  if (typeof old !== 'string') throw Error('Falta la regla vigente de Agenda.');

  const after = 'newData.parent().parent().parent()';
  const eventOT = "(data.child('otKey').isString() ? data.child('otKey').val() : (data.child('otFbKey').isString() ? data.child('otFbKey').val() : (data.child('ordenTrabajoKey').isString() ? data.child('ordenTrabajoKey').val() : data.child('ordenTrabajoFbKey').val())))";
  const ot = "root.child('sisventas/ordenes_trabajo').child(" + eventOT + ")";
  const sale = ot + ".child('ventaFbKey').val()";
  const removedSale = "(!" + after + ".child('sisventas/ventas').child(" + sale + ").exists())";
  if (old.split(removedSale).length !== 2) throw Error('La regla vigente de Agenda cambió.');

  const receipt = after + ".child('sv_labor_receipts').child(auth.token.opId).child('result')";
  const claimKey = receipt + ".child('reclamoKey').val()";
  const existingClaim = "root.child('sisventas/reclamos').child(" + claimKey + ")";
  const retainedClaim = after + ".child('sisventas/reclamos').child(" + claimKey + ")";
  const existingSale = "root.child('sisventas/ventas').child(" + sale + ")";
  const keptSale = after + ".child('sisventas/ventas').child(" + sale + ")";
  const otAliases = ['otKey','otFbKey','otId','otNumero','ot','ordenTrabajoId','ordenTrabajoKey','ordenTrabajoFbKey'];
  const oldOTKeys = ['otKey','otFbKey'];
  const claimAliases = ['reclamoKey','reclamoFBKey','reclamoFbKey'];
  const absentOT = record => otAliases.map(field => "!" + record + ".child('" + field + "').exists()");
  const matching = (record, fields, id) => fields.map(field =>
    "(!" + record + ".child('" + field + "').exists() || " + record + ".child('" + field + "').val() === " + id + ")"
  );
  const one = (record, fields, id) => '(' + fields.map(field =>
    record + ".child('" + field + "').val() === " + id
  ).join(' || ') + ')';
  const detachedOT = [
    receipt + ".child('detachedKind').val() === 'ot'",
    receipt + ".child('targetKey').val() === " + eventOT,
    receipt + ".child('reclamoKey').isString()",
    "data.child('origen').val() === 'reclamo'",
    "data.child('tipo').val() === 'reclamo'",
    one('data', claimAliases, claimKey),
    ...matching('data', claimAliases, claimKey),
    one(ot, claimAliases, claimKey),
    ...matching(ot, claimAliases, claimKey),
    one(existingSale, claimAliases, claimKey),
    one(existingClaim, ['ventaKey','ventaFbKey'], sale),
    one(existingClaim, oldOTKeys, eventOT),
    retainedClaim + '.exists()',
    one(retainedClaim, ['ventaKey','ventaFbKey'], sale),
    keptSale + '.exists()',
    one(keptSale, claimAliases, claimKey),
    ...absentOT(keptSale),
    ...absentOT(retainedClaim)
  ].map(condition => '(' + condition + ')').join(' && ');

  leaf['.write'] = old.replace(removedSale, '(' + removedSale + ' || (' + detachedOT + '))');

  const orderLeaf = next.rules.sisventas.ordenes_trabajo?.$record;
  const orderRule = orderLeaf?.['.write'];
  const originalSale = "data.child('ventaFbKey').val()";
  const retainedOrderSale = after + ".child('sisventas/ventas').child(" + originalSale + ")";
  const removedOrderSale = "(!" + retainedOrderSale + ".exists())";
  if (typeof orderRule !== 'string' || orderRule.split(removedOrderSale).length !== 2) {
    throw Error('La regla de borrado de la OT cambió.');
  }
  const detachOrder = [
    receipt + ".child('detachedKind').val() === 'ot'",
    receipt + ".child('targetKey').val() === $record",
    receipt + ".child('reclamoKey').isString()",
    one('data', claimAliases, claimKey),
    ...matching('data', claimAliases, claimKey),
    one(existingClaim, oldOTKeys, '$record'),
    ...matching(existingClaim, oldOTKeys, '$record'),
    one(existingClaim, ['ventaKey','ventaFbKey'], originalSale),
    retainedClaim + '.exists()',
    one(retainedClaim, ['ventaKey','ventaFbKey'], originalSale),
    retainedOrderSale + '.exists()',
    one(retainedOrderSale, claimAliases, claimKey),
    ...absentOT(retainedOrderSale),
    ...absentOT(retainedClaim)
  ].map(condition => '(' + condition + ')').join(' && ');
  orderLeaf['.write'] = orderRule.replace(removedOrderSale, '(' + removedOrderSale + ' || (' + detachOrder + '))');

  const summaryLeaf = next.rules.sisventas.listados_resumen?.ordenes_trabajo?.$record;
  const summaryRule = summaryLeaf?.['.write'];
  const summaryAfter = after + '.parent()';
  const sourceOrder = "root.child('sisventas/ordenes_trabajo').child($record)";
  const summarySale = "(!" + summaryAfter + ".child('sisventas/ventas').child(" + sourceOrder + ".child('ventaFbKey').val()).exists())";
  if (typeof summaryRule !== 'string' || summaryRule.split(summarySale).length !== 2) {
    throw Error('La regla de borrado del resumen de OT cambió.');
  }
  const summaryProof = detachOrder.replaceAll(after, summaryAfter).replaceAll("data.child(", sourceOrder + ".child(");
  summaryLeaf['.write'] = summaryRule.replace(summarySale, '(' + summarySale + ' || (' + summaryProof + '))');


  return next;
}
module.exports = {build};
