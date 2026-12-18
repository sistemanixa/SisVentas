'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {review,render,file}=require('../scripts/v4-coverage/review-operations.cjs');
const rows=require('../scripts/v4-coverage/operation-reviews.json');
test('114 operaciones con fuentes y seis responsables en el informe',()=>{
 const a=review();
 assert.equal(a.length,114);
 assert.equal(new Set(a.map(r=>r.team)).size,6);
 assert.equal(require('node:fs').readFileSync(file,'utf8').replaceAll('\r\n','\n'),render(a));
});
test('rechaza referencias inventadas, repetidas y sin cobertura',()=>{
 assert.throws(()=>review([{...rows[0],reader:'lectorImaginario114'}]),/referencia ausente/);
 assert.throws(()=>review([rows[0],rows[0]]),/repetido/);
 assert.throws(()=>review([]),/Faltan/);
});
