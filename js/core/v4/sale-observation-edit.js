(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SVV4SaleObservationEdit = api;
})(globalThis, function () {
  'use strict';
  const inflight = new WeakMap();
  const fail = (code, message) => Object.assign(Error(message), {code});
  const denied = () => fail('SV_V4_SALE_EDIT_DENIED', 'Volvé a abrir la venta con permiso de edición.');
  const conflict = () => fail('SV_V4_SALE_EDIT_CONFLICT', 'La venta cambió. Volvé a abrirla antes de guardar.');
  const point = value => typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    !/[.#$\[\]/\u0000-\u001f\u007f]/.test(value) && !['__proto__','prototype','constructor'].includes(value);
  function original(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ['_svListSummary','_svPagedSummary','_svPagedCollectionRecord','_svPageRow'].some(key => value[key])) throw conflict();
    const copy = structuredClone(value);
    delete copy.fbKey;
    return copy;
  }

  // Routes an existing sale's observation through the coordinated commercial
  // writer. This adapter never builds economics or rewrites the document.
  function create(root) {
    const owner = root.SVCommercialOwnership;
    const writer = root.SVLaborWrites;
    const equal = root.SVGuardedWrites?.equal;
    if (typeof owner?.captureWriteContext !== 'function' || typeof owner?.isWriteContext !== 'function' ||
        typeof writer?.atomic !== 'function' || typeof equal !== 'function') throw denied();
    if (!inflight.has(root)) inflight.set(root, new Set());
    const busy = inflight.get(root);
    async function save({key, baseline, observation, mirrorLegacyAlias = false, evidence} = {}) {
      if (!point(key) || baseline?.fbKey !== key || typeof observation !== 'string' || observation.length > 2000) {
        throw fail('SV_V4_SALE_EDIT_INPUT', 'Revisá la observación y la ficha original de la venta.');
      }
      const user = root.fbAuth?.currentUser, uid = root.currentUserUid, role = root.currentRole;
      const context = owner.captureWriteContext('ventas');
      const before = original(baseline);
      const mayEdit = root.SVV4Session?.bind(root).editGuard('venta.guardar',{venta:before}) ??
        (()=>root.tienePermiso?.('ventas.editar',{venta:before})===true);
      const check = () => {
        if (!uid || user?.uid !== uid || root.fbAuth?.currentUser !== user || root.currentUserUid !== uid ||
            root.currentRole !== role || root._impersonacionOriginal || root.navigator?.onLine === false ||
            !owner.isWriteContext(context) || !mayEdit()) throw denied();
      };
      check();
      if (!point(before.responsableUid) || role !== 'admin' && before.responsableUid !== uid) throw denied();
      const text = observation.trim();
      const trace = evidence ? structuredClone(evidence) : {};
      if (Object.keys(trace).length) {
        const oldAudit = before.audit ?? [];
        if (Object.keys(trace).some(field => !['audit','ventaEditada','editadaPor','fechaEdicion'].includes(field)) ||
            !Array.isArray(oldAudit) || !Array.isArray(trace.audit) || trace.audit.length !== oldAudit.length + 1 ||
            trace.audit.at(-1)?.accion !== 'Venta editada' || !equal(trace.audit.slice(0,-1),oldAudit)) throw conflict();
      }
      if ((before.observaciones ?? before.obs ?? '') === text) return {status:'unchanged'};
      if (busy.has(key)) throw fail('SV_V4_SALE_EDIT_PENDING', 'La observación ya se está guardando.');
      busy.add(key);
      try {
        const path = 'sisventas/ventas/' + key;
        const result = await writer.atomic({paths:[path], build(values) {
          check();
          if (!equal(original(values[path]), before)) throw conflict();
          return {[path + '/observaciones']:text,...(mirrorLegacyAlias ? {[path + '/obs']:text} : {}),
            ...Object.fromEntries(Object.entries(trace).map(([field,value])=>[path+'/'+field,value]))};
        }});
        if (result?.committed !== true) throw fail('SV_V4_SALE_EDIT_UNCONFIRMED', 'Verificá la venta antes de volver a guardar.');
        try { check(); }
        catch { return {status:'committed', contextRetired:true}; }
        try { owner.refresh?.('ventas'); }
        catch { return {status:'committed', refreshPending:true}; }
        return {status:'committed'};
      } finally {
        busy.delete(key);
      }
    }
    return Object.freeze({save});
  }
  return Object.freeze({create});
});
