'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),engine=require('../js/core/smart-search.v1');
const model=require('../js/core/sales-search-model.v1');
test('conserva puntuación de códigos y admite mayúsculas, tildes y espacios',()=>{
 assert.ok(engine.contains('CÁMARA  Exterior','camara exterior'));
 assert.equal(engine.contains('P-114','P-14'),false);
 assert.equal(engine.contains('P-100','P100'),false);
 engine.clear();assert.ok(engine.contains('Árbol','arbol'));
});
test('el fragmento depende de la muestra y no del nombre ni de una posición fija',()=>{
 const q=model.query('abcdef');
 assert.equal(engine.choose(q.text,q.term,['bcdef','cdef']),Buffer.from('abc').toString('hex'));
 assert.equal(engine.choose(q.text,q.term,['abcde','abcd']),Buffer.from('def').toString('hex'));
 assert.equal(engine.choose(q.text,q.term,[]),q.term);
});
test('un fragmento seleccionado siempre pertenece al índice y se confirma el texto íntegro',()=>{
 for(const term of ['Árboles altos','P-10024','domótica','Seguridad','Mantenimiento','José Luis']){
 const q=model.query(term),row={client:term};
 assert.ok(model.terms(row).includes(engine.choose(q.text,q.term,['man','altos','dom','seg','jose'])));
 assert.ok(model.matches(row,q.text));assert.equal(model.matches({client:q.text.slice(0,3)},q.text),false);
 }
});
