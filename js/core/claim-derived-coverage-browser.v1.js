(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root, require('./claim-derived-coverage.v1'),
      require('./claim-delete-policy'), require('./stock-model-digest'));
  } else {
    root.SVClaimDerivedCoverageBrowser = factory(root, root.SVClaimDerivedCoverage,
      root.SVClaimDeletePolicy, root.SVStockImages);
  }
})(globalThis, function(root, Coverage, Links, Images) {
  'use strict';
  // Like claim-delete-links, hash raw JSON for reads and queries. Only the
  // transition hash uses RTDB normalization (which collapses {} into null).
  function canonical(x) {
    if (x == null) return 'null';
    if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
    if (typeof x !== 'object') return JSON.stringify(x);
    return '{' + Object.keys(x).filter(k=>x[k]!==undefined).sort()
      .map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',') + '}';
  }
  function fail(message) {
    throw Object.assign(Error(message),{code:'SV_CLAIM_DERIVED_COVERAGE'});
  }
  async function hash(text) {
    if (!root.crypto?.subtle?.digest) fail('Falta WebCrypto para verificar los vínculos.');
    const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  }
  const prepared=new WeakMap();
  async function prepare(evidence) {
    if (!evidence?.claim || !evidence.snapshot) fail('Falta evidencia de vínculos.');
    const copy=structuredClone(evidence);
    const text=canonical(copy.claim);
    const [original,empty,absent,source]=await Promise.all([
      hash(text),hash('{}'),hash('null'),Images.sourceDigest(copy.claim)
    ]);
    const raw=new Map([[text,original],['{}',empty],['null',absent]]);
    const images={
      sourceDigest(row) {
        if (canonical(row)!==text) fail('Cambió la lectura del reclamo.');
        return source;
      },
      digest(row) {
        const key=canonical(row);
        if (!raw.has(key)) fail('Lectura sin huella preparada.');
        return raw.get(key);
      }
    };
    if (original!==copy.snapshot.reads?.['sisventas/reclamos/'+copy.claimKey])
      fail('La huella original del reclamo no coincide.');
    const validator=typeof Coverage.create==='function'?Coverage.create(Links,images):Coverage;
    prepared.set(copy,{validator,image:canonical(copy)});
    return copy;
  }
  function validate({transition,evidence}={}) {
    const entry=prepared.get(evidence);
    if (!entry || entry.image!==canonical(evidence)) fail('Evidencia ausente, modificada o sin preparar.');
    return entry.validator.validate({transition,evidence});
  }
  function wrapReadDerived(readDerived) {
    if (typeof readDerived!=='function') fail('Falta la consulta de vínculos.');
    return async input=>prepare(await readDerived(input));
  }
  async function verify({transition,evidence}={}) {
    const plan=structuredClone(transition);
    return validate({transition:plan,evidence:await prepare(evidence)});
  }
  return Object.freeze({prepare,validate,verify,wrapReadDerived});
});
