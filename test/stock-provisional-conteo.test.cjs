'use strict';
// test/stock-provisional-conteo.test.cjs · a4a44ddc · solo datos sintéticos.
// El actor ya autorizado se simula. Ninguno de los dos modelos decide permisos.
const test = require('node:test');
const assert = require('node:assert/strict');
const {provisional} = require('../scripts/lib/stock-provisional.cjs');
const {plan} = require('../js/core/inventory-count-model.v1.js');

function escenario() {
  const previo = {general:7,reservado:6,assignments:[5,2],receipts:[2,1],
    enCompra:12,regularized:true};
  const p = provisional(previo);
  // Apertura simulada del saldo único. La custodia queda documentada aparte.
  const apertura = {general:p.available,reservado:0,enCompra:p.enCompra,
    consumido:4,rendicionesOT:{A:{enReserva:2},B:{enReserva:1}}};
  const orden = {id:'conteo_1',uid:'operador_ficticio',ts:100,
    reason:'Recuento físico posterior',count:9,expectedGeneral:10,expectedReserved:0};
  return {previo,p,apertura,orden};
}

test('dos custodios y exceso de asignación conservan avisos hasta el recuento',()=>{
  const {p}=escenario();
  assert.deepEqual(p,{available:10,held:3,assigned:7,enCompra:12,
    assignedMismatch:true,regularized:true,needsPhysicalCount:true});
});

for (const [count,delta] of [[9,-1],[12,2],[0,-10]]) {
  test('conteo posterior de '+count+' reemplaza solo el disponible y deja evidencia',()=>{
    const {apertura,orden}=escenario();
    const antes=structuredClone(apertura);
    const cmd={...orden,count};
    const fin=plan(apertura,cmd);
    assert.deepEqual(apertura,antes);
    assert.equal(fin.general,count);
    for (const k of ['reservado','enCompra','consumido','rendicionesOT'])
      assert.deepEqual(fin[k],antes[k]);
    const asiento=fin.ajustesConteo[cmd.id];
    assert.equal(asiento.cantidadAnterior,10);
    assert.equal(asiento.cantidadContada,count);
    assert.equal(asiento.diferencia,delta);
    assert.equal(asiento.usuarioUid,cmd.uid);
    assert.equal(asiento.motivo,cmd.reason);
    assert.deepEqual(plan(fin,cmd),fin);
    assert.throws(()=>plan(fin,{...cmd,count:11}),/otros datos/);
  });
}

test('recepción física parcial antes del corte libera solo lo recibido',()=>{
  const {previo}=escenario();
  const recibido={...previo,general:8,reservado:5,receipts:[1,1],assignments:[4,2]};
  assert.equal(provisional(recibido).available,11);
  assert.equal(provisional(recibido).held,2);
});

test('recuento decimal sobre apertura sin volver a descontar custodia',()=>{
  const p=provisional({general:0.1,reservado:0.4,receipts:[0.2],assignments:[0.4]});
  const {orden}=escenario();
  const fin=plan({general:p.available,reservado:0},{...orden,expectedGeneral:0.3,count:0.35});
  assert.equal(fin.ajustesConteo.conteo_1.diferencia,0.05);
});

test('cambio entre apertura y conteo exige actualizar el saldo esperado',()=>{
  const {apertura,orden}=escenario();
  for(const cambio of [{general:11},{reservado:1}])
    assert.throws(()=>plan({...apertura,...cambio},orden),/stock cambió/);
});

test('sin diferencia no crea asiento y sin identificación o motivo no ajusta',()=>{
  const {apertura,orden}=escenario();
  assert.throws(()=>plan(apertura,{...orden,count:10}),/No hay diferencia/);
  assert.throws(()=>plan(apertura,{...orden,uid:''}),/identificó/);
  assert.throws(()=>plan(apertura,{...orden,reason:''}),/motivo/);
  assert.equal(apertura.ajustesConteo,undefined);
});

test('aplicar el conteo al saldo anterior deja reserva y distorsiona la reapertura',()=>{
  const {previo,orden}=escenario();
  const legado=plan(previo,{...orden,expectedGeneral:7,expectedReserved:6});
  assert.equal(legado.reservado,6);
  assert.equal(provisional(legado).available,12); // 9 contadas + 6 - 3
  assert.notEqual(provisional(legado).available,orden.count);
});
