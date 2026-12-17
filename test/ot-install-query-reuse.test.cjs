'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Fixture=require('./helpers/ot-performance-fixture.cjs'),Index=require('../cotizador/record-list-model');
const root='sisventas/ordenes_trabajo',other=root+'/another';
async function setup(){
 const f=await Fixture.create({rowCount:3,otherCount:0,prepare:data=>{
  const row={id:'OT-SECOND',ventaFbKey:'sale',estado:'en_curso',notasTecnico:'x'.repeat(100000),materiales:[]};
  data.sisventas.ordenes_trabajo.another=row;
  data.sisventas.listados_resumen.ordenes_trabajo.another=Index.summary('ordenes_trabajo',row);
 }});
 const before=structuredClone(f.get(root+'/ot/materiales'));
 f.body.changes.materiales.splice(1,2,...before.slice(1));f.body.changes.custodiaRendida=false;
 return {f,before};
}
test('install one row reuses primary sale query, leaving other rows untouched',async()=>{
 const {f,before}=await setup();
 await f.api.execute(f.identity,f.body);
 const after=f.get(root+'/ot/materiales');
 a.equal(after[0].instalada,2);a.deepEqual(after.slice(1),before.slice(1));
 const gets=f.requests.filter(r=>r.method==='GET'),points=gets.filter(r=>r.path===other);
 console.log({gets:gets.length,points:points.length});
 a.equal(f.commits.length,1);a.equal(points.length,0);
 a.equal(gets.filter(r=>r.path===root&&r.query).length,2);
});
test('concurrent change to another primary OT aborts installation',async()=>{
 const {f,before}=await setup();let hits=0;
 f.onRequest(r=>{if(r.method==='GET'&&r.path===root&&r.query&&++hits===2)f.set(other+'/observaciones','changed');});
 await a.rejects(f.api.execute(f.identity,f.body),e=>e.statusCode===409);
 a.equal(hits,2);a.equal(f.commits.length,0);a.deepEqual(f.get(root+'/ot/materiales'),before);
});

test('install one when there is only one OT still verifies the primary query',async()=>{
 const f=await Fixture.create({rowCount:3,otherCount:0});
 const rows=structuredClone(f.get(root+'/ot/materiales'));
 f.body.changes.materiales.splice(1,2,...rows.slice(1));f.body.changes.custodiaRendida=false;
 await f.api.execute(f.identity,f.body);
 const gets=f.requests.filter(r=>r.method==='GET');
 console.log({onlyOneOT:gets.length});
 a.equal(gets.filter(r=>r.path===root&&r.query).length,2);
 a.equal(f.commits.length,1);
 a.deepEqual(f.get(root+'/ot/materiales').slice(1),rows.slice(1));
});

test('one installation on a single open OT has constant product reads for 1, 3 and 37 rows',async()=>{
 const counts=[];
 for(const rowCount of [1,3,37]){
  const f=await Fixture.create({rowCount,otherCount:0});
  const prior=structuredClone(f.get(root+'/ot/materiales'));
  f.body.changes.materiales=[f.body.changes.materiales[0],...prior.slice(1)];
  f.body.changes.custodiaRendida=rowCount===1;
  await f.api.execute(f.identity,f.body);
  const reads=f.requests.filter(r=>r.method==='GET');
  counts.push(reads.length);
  a.ok(reads.filter(r=>r.path==='sisventas/productos').every(r=>r.query.value==='PF0'));
  a.equal(f.commits.length,1);a.deepEqual(f.get(root+'/ot/materiales').slice(1),prior.slice(1));
 }
 console.log({counts});a.equal(new Set(counts).size,1);
});
