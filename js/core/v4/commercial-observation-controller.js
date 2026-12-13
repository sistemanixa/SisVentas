(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVV4CommercialObservationController = api;
})(globalThis, function () {
  'use strict';
  const generatedSaleFields = new Set(['ventaEditada','editadaPor','fechaEdicion']);
  const noteFields = new Set(['observaciones','obs']);
  const isSummary = value => ['_svListSummary','_svPagedSummary','_svPagedCollectionRecord','_svPageRow'].some(key => value?.[key]);

  function observationOnly(record, baseline, equal, domain) {
    if (!record?.fbKey || record.fbKey !== baseline?.fbKey || isSummary(record) || isSummary(baseline) ||
        typeof baseline.responsableUid !== 'string' || !baseline.responsableUid ||
        typeof record.observaciones !== 'string' || record.observaciones.length > 2000 ||
        (record.obs !== undefined && record.obs !== record.observaciones)) return false;
    // Clearing a note with a historical alias must keep the aliases in sync.
    const text = record.observaciones.trim();
    if ((baseline.observaciones ?? baseline.obs ?? '') === text) return false;
    const priorAudit = baseline.audit ?? [];
    const generatedAudit = domain === 'ventas' && Array.isArray(priorAudit) && Array.isArray(record.audit) &&
      record.audit.length === priorAudit.length + 1 && record.audit.at(-1)?.accion === 'Venta editada' &&
      equal(record.audit.slice(0,-1), priorAudit);
    return Object.keys(record).every(key => noteFields.has(key) || (key === 'audit' && generatedAudit) ||
      (generatedAudit && generatedSaleFields.has(key)) || equal(record[key], baseline[key]));
  }

  function create(root) {
    const equal = root.SVGuardedWrites?.equal;
    if (typeof equal !== 'function') throw Error('No está listo el guardado comercial.');
    const sale = root.SVV4SaleObservationEdit?.create(root);
    async function trySale(record, baseline) {
      if (!sale || !observationOnly(record, baseline, equal, 'ventas')) return null;
      const text = record.observaciones.trim();
      const evidence = !equal(record.audit,baseline.audit) ?
        Object.fromEntries(['audit',...generatedSaleFields].filter(key=>Object.hasOwn(record,key)).map(key=>[key,record[key]])) : undefined;
      const result = await sale.save({key:record.fbKey, baseline, observation:text, mirrorLegacyAlias:true,evidence});
      if (result.contextRetired) throw Object.assign(Error('La observación se guardó en la sesión anterior.'), {confirmed:true});
      return {...baseline, ...evidence, observaciones:text, obs:text};
    }
    async function tryBudget(record, baseline, context) {
      if (!observationOnly(record, baseline, equal, 'presupuestos')) return null;
      const owner = root.SVCommercialOwnership;
      const mayEdit = root.SVV4Session?.bind(root).editGuard('presupuesto.guardar',{presupuesto:baseline}) ??
        (()=>root.tienePermiso?.('presupuestos.editar',{presupuesto:baseline})===true);
      const check = () => {
        if (!owner.isWriteContext(context) || root._impersonacionOriginal ||
            (root.currentRole !== 'admin' && baseline.responsableUid !== root.currentUserUid) ||
            !mayEdit()) {
          throw Error('Volvé a abrir el presupuesto con permiso de edición.');
        }
      };
      check();
      const text = record.observaciones.trim();
      const changes = {observaciones:text,...(Object.hasOwn(baseline,'obs') ? {obs:text} : {})};
      const saved = await root.SVGuardedWrites.save('sisventas/presupuestos/'+record.fbKey,baseline,changes,true);
      try { check(); }
      catch { throw Object.assign(Error('La observación se guardó en la sesión anterior.'), {confirmed:true}); }
      return {...saved,fbKey:record.fbKey};
    }
    return Object.freeze({trySale,tryBudget});
  }
  return Object.freeze({create,observationOnly});
});
