(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./claim-delete-policy'), require('./stock-model-digest'));
  else root.SVClaimDerivedCoverage = Object.freeze({create:factory});
})(globalThis, function create(Links, Images) {
  'use strict';
  const row = x => x && typeof x === 'object' && !Array.isArray(x) &&
    [null,Object.prototype].includes(Object.getPrototypeOf(x));
  function requireProof(ok, message) {
    if (!ok) throw Object.assign(Error(message), {code:'SV_CLAIM_DERIVED_COVERAGE'});
  }

  // evidence must come from claim-delete-links.resolve, not UI flags or summaries.
  // Snapshot equality must still be enforced atomically by the caller at commit.
  function validate({transition, evidence} = {}) {
    requireProof(transition?.requiresCompleteDerivedCoverage === true &&
      transition.record?.resolucion === 'sin_resolver' && transition.record.resuelto === false,
      'Falta el plan de cierre sin resolver.');
    requireProof(row(evidence) && row(evidence.claim) && row(evidence.snapshot),
      'Falta el resultado completo de la búsqueda de vínculos.');
    const {claimKey,claim,snapshot:{reads,queries}} = evidence;
    const {conditions} = transition;
    requireProof(typeof Images?.digest === 'function' && typeof Images.sourceDigest === 'function',
      'Falta el cálculo de huellas originales de vínculos.');
    requireProof(claimKey === transition.claimKey && conditions?.present === true &&
      conditions.expectedRevision === (claim._svListRevision ?? 0) &&
      typeof conditions.expectedHash === 'string' &&
      conditions.expectedHash === Images.sourceDigest(claim),
      'La evidencia no corresponde a la versión del reclamo.');
    requireProof(evidence.saleKey === null && evidence.sale === null &&
      [evidence.orders,evidence.agenda].every(m=>row(m) && !Object.keys(m).length),
      'Hay vínculos derivados o faltan los resultados de ventas, OT o agenda.');
    Links.assertClaimCascade(evidence);
    const path = 'sisventas/reclamos/' + claimKey;
    requireProof(row(reads) && Object.keys(reads).length === 1 && Object.hasOwn(reads,path) &&
      reads[path] === Images.digest(claim), 'Falta la lectura original del reclamo o cambió.');
    requireProof(row(queries), 'Faltan consultas inversas de ventas y OT.');
    const refs = new Set([claimKey]);
    for (const ref of [claim.id,claim.numero]) {
      if (ref == null || ref === '') continue;
      requireProof(typeof ref === 'string', 'Identificador sin cobertura de búsqueda inversa.');
      refs.add(ref);
    }
    const empty = new Set([Images.digest(null),Images.digest({})]);
    let count = 0;
    for (const domain of ['ventas','ordenes_trabajo'])
      for (const field of ['reclamoKey','reclamoFbKey','reclamoFBKey','reclamoId'])
        for (const value of refs) {
          const key = JSON.stringify([domain,field,value]);
          requireProof(Object.hasOwn(queries,key) && typeof queries[key] === 'string' && empty.has(queries[key]),
            'Falta verificar la ausencia de vínculos en ' + domain + ' por ' + field + '.');
          count++;
        }
    requireProof(Object.keys(queries).length === count,'Hay consultas ajenas al cierre simple.');
    return Object.freeze({claimKey,expectedHash:conditions.expectedHash,requiresAtomicRecheck:true,
      snapshot:Object.freeze({reads:Object.freeze({...reads}),queries:Object.freeze({...queries})})});
  }
  return Object.freeze({validate});
});
