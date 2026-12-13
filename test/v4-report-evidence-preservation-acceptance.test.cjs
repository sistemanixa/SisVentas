'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {currentFixture}=require('./helpers/v4-p1-current-fixture.cjs');
test('V4-39 editar informe conserva evidencia ya almacenada y concurrente; acuse tardío no borra formulario nuevo',async()=>{
 const f=currentFixture('equipment-report-operations.test.cjs');
 const base={fbKey:'r',cliente:'Ficticio',numero:'IT-FICTICIO',obs:'Original',adjuntos:{a:{url:'https://images.invalid/original.png',sha:'synthetic-original'}},materialesHistoricos:{qty:2,costo:7.13,comision:8.27}};
 f.c.informesData=[structuredClone(base)];f.c.editarInforme('r');f.nodes['inf-obs'].value='Actualizada';
 const authoritative={...structuredClone(base),adjuntos:{...base.adjuntos,b:{url:'https://images.invalid/concurrent.png',sha:'synthetic-concurrent'}}};
 f.records.set('sisventas/informes/r',authoritative);const task=f.c.guardarInforme('completado');await new Promise(setImmediate);
 // The fake SDK applies the original transaction before its Promise ACK is handled.
 // Retiring the old form cancels its UI result even though the original was stored.
 assert.equal(f.transactions.length,1);f.finish(0);f.c.abrirNuevoInforme();f.nodes['inf-cliente'].value='Nueva ficha';assert.equal(await task,false);
 const actual=f.records.get('sisventas/informes/r');assert.equal(actual.obs,'Actualizada');assert.deepEqual(actual.adjuntos,authoritative.adjuntos);assert.deepEqual(actual.materialesHistoricos,base.materialesHistoricos);
 assert.equal(f.nodes['inf-cliente'].value,'Nueva ficha');assert.equal(f.stats().closedReports,0);assert.equal(f.c.informeActualId,null);assert.equal(f.records.size,1);
});
