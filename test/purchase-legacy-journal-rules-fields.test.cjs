'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),F=require('../scripts/lib/purchase-legacy-journal-rules-fields.cjs'),C=require('../scripts/lib/purchase-closed-shape-fields.cjs');
test('diarios históricos sólo eliminan hojas y los archivos sólo crean hojas cerradas',()=>{
 const fields=F.fields();assert(fields.length>2000);assert(fields.every(f=>f.closedShape&&['create','delete'].includes(f.mode)&&f.parts.every(p=>typeof p==='string')));
 for(const row of fields){if(row.parts[0]==='recuperacionesCompra')assert.equal(row.mode,'create');else{assert.equal(row.mode,'delete');assert.equal(row.closedType,'(false)');}assert(!row.parts.some(p=>p.includes('/')));assert(row.closedTokens.every(p=>typeof p==='string'));}
 const photo=fields.find(f=>f.parts.join('/').includes('movements/$journalIndex/item/imagenUrl')&&f.mode==='create');assert(photo);assert(photo.closedType.includes('4194368'));
});
test('identidades y cotas históricas conservan discriminadores y límites reales',()=>{
 const receipt=new RegExp('^'+F.indexPattern('$legacyId','receipt')+'$');assert(receipt.test('r_123_abc'));assert(!receipt.test('cancel_123'));
 for(const [name,action,last,invalid]of [['$provider','exterior-cancellation','29','30'],['$journalStep','exterior-application','19','20'],['$journalStep','exterior-cancellation','40','41'],['$journalIndex5','exterior-application','4095','4096'],['$plannedOrder','generation','99','100']]){const re=new RegExp('^'+F.indexPattern(name,action)+'$');assert(re.test(last));assert(!re.test(invalid));assert(!re.test('constructor'));}
 assert.throws(()=>F.indexPattern('$unknown','receipt'));
});
test('sólo patrones históricos constatados se incorporan y el slash se escapa para Rules',()=>{
 const expression=C.scalarType({type:'pattern-string',pattern:'^sisventas/ventas/[-A-Za-z0-9_]{1,160}$'});assert(expression.includes('sisventas\\/ventas\\/'));assert.throws(()=>C.scalarType({type:'pattern-string',pattern:'.*'}));
});

test('todos los índices del diario acotado incluyen las filas 1 a 9 sin admitir 100 ni ceros iniciales',()=>{
 for(const name of ['$journalIndex','$plannedItem','$plannedOrder','$saleItem','$legacyMaterial','$appliedCode','$auditProduct']){
  const re=new RegExp('^'+F.indexPattern(name,'receipt')+'$');
  for(let index=0;index<100;index++)assert(re.test(String(index)),name+' '+index);
  for(const invalid of ['100','01','00','-1','1.0','1/2','constructor',''])assert(!re.test(invalid),name+' '+invalid);
 }
});
