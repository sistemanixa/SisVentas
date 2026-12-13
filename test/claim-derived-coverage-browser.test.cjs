'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const Links=require('../cotizador/claim-delete-links');
const Images=require('../js/core/stock-model-digest');
const Model=require('../js/core/claim-business-model.v1');
const NodeCoverage=require('../js/core/claim-derived-coverage.v1');
const Port=require('../js/core/claim-derived-coverage-browser.v1');
const plain=x=>JSON.parse(JSON.stringify(x));
function browser(crypto=globalThis.crypto) {
  const ctx=vm.createContext({crypto,TextEncoder});
  // JSON records are reconstructed in the VM realm, as in a browser.
  vm.runInContext('window=globalThis; structuredClone=x=>JSON.parse(JSON.stringify(x))',ctx);
  for(const name of ['stock-model-digest','claim-delete-policy','claim-derived-coverage.v1',
    'claim-derived-coverage-browser.v1']) {
    const filename=require.resolve('../js/core/'+name+'.js');
    vm.runInContext(fs.readFileSync(filename,'utf8'),ctx,{filename});
  }
  assert.equal(vm.runInContext('typeof require + typeof module',ctx),'undefinedundefined');
  return ctx.SVClaimDerivedCoverageBrowser;
}
async function fixture(empty=null,linked=false) {
  const claimKey='C1', before={estado:'nuevo',numero:'Nº 7',id:'Á-1',creadorUid:'u',
    cliente:'Ñandú ☀',detalle:{z:null,a:[3,'í',false]},_svListRevision:2,_svListOperation:'anterior'};
  const expectedHash=Images.sourceDigest(before);
  const transition=Model.transition({claimKey,before,expectedHash,kind:'close-unresolved',
    command:{id:'op1',uid:'u',name:'Ficticio',at:1780000000000}});
  const db={'sisventas/reclamos':{C1:before},'sisventas/ventas':linked?{V:{reclamoId:'Á-1'}}:{}};
  const evidence=await Links.resolve({claimKey,expectedHash:Images.digest(before),
    read:path=>path==='sisventas/reclamos/C1'?before:null,
    query(path,k,v) {
      const rows=Object.entries(db[path]||{}).filter(([,row])=>row[k]===v);
      return rows.length?Object.fromEntries(rows):empty;
    }});
  return {transition,evidence};
}
for(const empty of [null,{}]) test('paridad de huellas y cobertura para '+JSON.stringify(empty),async()=>{
  const input=await fixture(empty), initial=structuredClone(input);
  assert.notEqual(Images.digest(input.evidence.claim),input.transition.conditions.expectedHash);
  const expected=NodeCoverage.validate(input);
  assert.deepEqual(plain(await browser().verify(input)),expected);
  assert.deepEqual(await Port.verify(input),expected);
  assert.deepEqual(input,initial);
});
test('readDerived prepara la validación síncrona sin compartir evidencia mutable',async()=>{
  const port=browser(), input=await fixture();
  const evidence=await port.wrapReadDerived(async()=>input.evidence)({});
  const args={transition:input.transition,evidence};
  assert.deepEqual(plain(port.validate(args)),NodeCoverage.validate(input));
  delete evidence.snapshot.queries[Object.keys(evidence.snapshot.queries)[0]];
  assert.throws(()=>port.validate(args),/modificada/);
  assert.throws(()=>port.validate(input),/preparar/);
});
test('rechaza vínculo real, consulta omitida, lectura alterada y versión ajena',async()=>{
  const port=browser();
  await assert.rejects(port.verify(await fixture(null,true)),/vínculos/);
  for(const edit of [
    x=>delete x.evidence.snapshot.queries[Object.keys(x.evidence.snapshot.queries)[0]],
    x=>x.evidence.claim.detalle.z='cambio',
    x=>x.transition.conditions.expectedHash='incorrecta',
    x=>x.evidence.snapshot.queries[Object.keys(x.evidence.snapshot.queries)[0]]=Images.digest({V:1})
  ]) {
    const input=await fixture();
    edit(input);
    assert.throws(()=>NodeCoverage.validate(input));
    await assert.rejects(port.verify(input),{code:'SV_CLAIM_DERIVED_COVERAGE'});
  }
});
test('sin WebCrypto no se emite prueba',async()=>{
  await assert.rejects(browser(null).verify(await fixture()),/WebCrypto/);
});
