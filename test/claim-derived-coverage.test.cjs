'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Links = require('../cotizador/claim-delete-links');
const Model = require('../js/core/claim-business-model.v1');
const Images = require('../js/core/stock-model-digest');
const {validate} = require('../js/core/claim-derived-coverage.v1');

async function scenario({rows={},numero='N1',empty=null}={}) {
  const claimKey='C1', before={id:'R1',numero,estado:'nuevo',cliente:'Ficticio',
    creadorUid:'u',_svListRevision:3,_svListOperation:'prev'};
  const expectedHash=Images.sourceDigest(before);
  const transition=Model.transition({kind:'close-unresolved',claimKey,before,expectedHash,
    command:{id:'close1',uid:'u',name:'Operador',at:1780000000000}});
  const db={'sisventas/reclamos/C1':before,...rows};
  const evidence=await Links.resolve({claimKey,expectedHash,
    read:path=>db[path]??null,
    query(path,field,value) {
      const found=Object.entries(db).filter(([p,r])=>p.startsWith(path+'/') && r[field]===value);
      return found.length ? Object.fromEntries(found.map(([p,r])=>[p.slice(path.length+1),r])) : empty;
    }});
  return {transition,evidence};
}
test('el resolvedor y el plan reales cubren todas las referencias distintas',async()=>{
  for(const [numero,empty,count] of [['N1',null,24],['R1',{},16]]) {
    const input=await scenario({numero,empty}), copy=structuredClone(input);
    const result=validate(input);
    assert.equal(Object.keys(result.snapshot.queries).length,count);
    assert.equal(result.requiresAtomicRecheck,true);
    assert.deepEqual(input,copy);
    assert.equal(input.transition.requiresCompleteDerivedCoverage,true);
  }
});
test('cada consulta es indispensable',async()=>{
  const input=await scenario();
  for(const key of Object.keys(input.evidence.snapshot.queries)) {
    const altered=structuredClone(input);
    delete altered.evidence.snapshot.queries[key];
    assert.throws(()=>validate(altered),/ausencia/);
  }
});
test('un vínculo inverso impide cierre aunque se oculte la fila',async()=>{
  for(const path of ['sisventas/ventas/V','sisventas/ordenes_trabajo/T']) {
    const input=await scenario({rows:{[path]:{reclamoFBKey:'N1'}}});
    assert.throws(()=>validate(input),/vínculos/);
    Object.assign(input.evidence,{sale:null,saleKey:null,orders:{}});
    assert.throws(()=>validate(input),/ausencia/);
  }
});
for(const [name,change] of Object.entries({
  bandera:x=>x.evidence={complete:true},
  lectura:x=>x.evidence.snapshot.reads={},
  version:x=>x.evidence.claim.cliente='Otro',
  consultas:x=>x.evidence.snapshot.queries={},
  resumen:x=>x.evidence.claim._svListSummary=true,
  agenda:x=>delete x.evidence.agenda,
  reclamo:x=>x.evidence.claimKey='C2',
  plan:x=>delete x.transition.requiresCompleteDerivedCoverage
})) test('rechaza evidencia insuficiente o ajena: '+name,async()=>{
  const input=await scenario();
  change(input);
  assert.throws(()=>validate(input),{code:'SV_CLAIM_DERIVED_COVERAGE'});
});
