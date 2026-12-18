'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const registry=require('../js/core/v4/operation-registry'),{build}=require('../scripts/v4-pending-cases.cjs');
test('cada operación pendiente tiene una evidencia solicitada y un único caso',()=>{
 const rows=build(),ids=rows.flatMap(c=>c.ids);
 assert.equal(ids.length,new Set(ids).size);
 assert.deepEqual([...ids].sort(),registry.list().filter(o=>o.status==='pending').map(o=>o.id).sort());
 for(const c of rows){
  assert.ok(c.caseText&&c.owner&&['P0','P1'].includes(c.priority));
  assert.deepEqual(c.operations,c.ids.map(id=>registry.requireOperation(id)));
 }
});
test('un pendiente nuevo o retirado exige revisar el mapa',()=>{
 assert.throws(()=>build([...registry.list(),{status:'pending',id:'agenda.nuevo'}]),/Sin caso/);
 assert.throws(()=>build(registry.list().filter(o=>o.id!=='agenda.guardar')),/fuera de estado/);
});
test('el documento contiene todos los IDs de caso con su oráculo',()=>{
 const doc=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/V4_PENDING_CASES.md'),'utf8');
 for(const c of build())assert.ok(doc.includes('|'+[c.caseId,c.priority,c.owner,c.ids.join(', '),c.caseText].join('|')+'|'),c.caseId);
});

test('los seis equipos cubren los 61 casos sin cambiar el riesgo ni compartir una operación',()=>{
 const cases=build(),counts={},doc=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/V4_PENDING_CASES.md'),'utf8');
 assert.equal(cases.length,61);
 for(const c of cases){
  counts[c.team]=(counts[c.team]||0)+c.ids.length;
  assert.ok(doc.includes('|'+[c.caseId,c.priority,c.owner,c.ids.join(', '),c.caseText,c.team].join('|')+'|'));
 }
 assert.deepEqual(counts,{'Arquitectura':19,Frontend:25,Backend:16,QA:17,Seguridad:18,'Integración':19});
 assert.equal(cases.filter(c=>c.priority==='P0').flatMap(c=>c.ids).length,56);
});
