'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {build}=require('../scripts/v4-coverage/current-references.cjs');
const {review}=require('../scripts/v4-coverage/review-operations.cjs');
const result=build(),rows=result.entries;
test('El informe conserva las 114 operaciones pendientes sin promoverlas por coincidencia de texto',()=>{
 a.deepEqual([result.total,result.cases,result.conditions,result.differences],[114,61,36,51]);
 a.equal(new Set(rows.map(r=>r.id)).size,114);
 a.ok(rows.every(r=>r.status==='pending'));
 a.deepEqual(rows.filter(r=>r.scope==='policy').map(r=>r.id),['tareas.consultar']);
 a.equal(rows.filter(r=>r.scope==='excluded').length,3);
});
test('Las referencias indican líneas actuales y distinguen llamadas de declaraciones',()=>{
 const cache=new Map();
 for(const row of rows){
  const refs=[row.reader,row.writer].filter(Boolean);
  a.equal(refs.length>0,row.scope==='static',row.id);
  for(const ref of refs){
   if(!cache.has(ref.source))cache.set(ref.source,fs.readFileSync(path.join(__dirname,'..',ref.source),'utf8').split('\n'));
   a.ok(cache.get(ref.source)[ref.line-1].includes(ref.name.split('.').at(-1)),row.id);
  }
 }
 const item=id=>rows.find(r=>r.id===id);
 a.equal(item('clientes.guardar').reader.source,'js/core/v4/client-address-edit.js');
 a.equal(item('clientes.eliminar').reader.kind,'consumer');
 a.equal(item('venta.confirmar-cambios').reader.source,'js/core/stock-purchase-costs.v1.js');
 a.equal(item('ordentrabajo.checklist').reader.source,'js/modules/ot-checklist-direct.js');
 a.equal(item('soporte.cerrar-visita').reader.source,'js/core/labor-writes.js');
});
test('El informe rechaza duplicación, falta de filas y funciones inexistentes',()=>{
 const input=review();
 a.throws(()=>build([input[0],input[0]]),/repetida/);
 a.throws(()=>build([]),/Faltan operaciones/);
 a.throws(()=>build([{...input[0],writer:'ejemploQueNoExiste'}]),/Sin declaración/);
});
test('El registro concilia los canales sin ampliar la cobertura funcional',()=>{
 a.equal(result.currentDifferences,3);
 a.equal(rows.filter(r=>r.decision?.result==='updated').length,48);
 a.deepEqual(rows.filter(r=>r.decision?.result==='retained').map(r=>r.id),['sesion.verificar-pendiente']);
 a.ok(rows.filter(r=>r.differs).every(r=>r.scope==='excluded'||r.decision.result==='retained'));
 const original=require('./../scripts/v4-coverage/transport-evidence.json');
 for(const edit of [
  x=>x[0].needle='operación sin literal de origen',
  x=>x[0].needle=' ',
  x=>x[0].source='../origen.js',
  x=>x[0].transport='external',
  x=>x.push(x[0])
 ]){
  const data=structuredClone(original);
  edit(data);
  a.throws(()=>build(review(),data));
 }
});

test('El inventario por rol distingue exclusiones del transporte registrado',()=>{
 const inventory=require('../docs/v4/brechas-101dc4ac/inventario.json');
 const summary=require('../docs/v4/brechas-101dc4ac/resumen.json');
 const byId=new Map(inventory.map(item=>[item.id,item]));
 a.equal(byId.size,inventory.length);
 a.equal(summary.ids,byId.size);
 a.equal(summary.casos,new Set(inventory.map(item=>item.caso)).size);
 a.deepEqual([...byId.keys()].sort(),rows.map(row=>row.id).sort());
 const totals={};
 for(const row of rows){
  const item=byId.get(row.id);
  a.equal(item.caso,row.caseId);
  a.equal(item.transporte,row.scope==='excluded'?'excluded':row.registered,row.id);
  a.ok(item.siguientePasoLocal && item.aceptacionPorRol && item.activacion,row.id);
  const key=item.exclusion??'normal';
  totals[key]=(totals[key]??0)+1;
 }
 a.deepEqual(totals,summary.exclusion);
});
