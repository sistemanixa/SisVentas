'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Plan = require('../js/core/purchase-exterior-close-plan.v1');

function compra() {
  const base = {listKey:'list',operationId:'operation_exterior',expectedDraftRevision:2,
    actorUid:'demo',stamp:100,date:'2026-12-05'};
  const simulator = {version:6,chosen:'remote',complete:true,extras:[],
    parameters:{payment:'USD',usd:'1621.25',remoteTotalARS:'80115.27',extraLogisticsUSD:'0'},
    rows:[{productKey:'P',code:'P',sourceLine:0,method:'exterior',providerKey:'provider',
      provider:'Proveedor',needed:3,existing:1,qty:2,agreed:'23.75'}]};
  const list = {fbKey:'list',estado:'preparacion',origen:'venta',ventaFbKey:'sale',
    items:[{linea:0,productoKey:'P',codigo:'P',cantidadNecesaria:3,descripcion:'Producto'}]};
  const sale = {id:'V1',cliente:'Ficticio',total:2730,subtotal:2730,descuento:0,iva:0,
    pagos:[{id:'keep'}],comisionados:['x'],items:[{productoKey:'P',cod:'P',qty:3,punit:910,
      sub:2730,costoUnitarioPresupuestado:157.25,costoTotalPresupuestado:471.75}]};
  const draft = {schema:1,flow:'exterior-direct',status:'draft',revision:2,operationId:'draft-id',simulator};
  const orders = Object.fromEntries(Plan.orderKeysFor({...base,list,simulator}).map(id=>[id,null]));
  return {...base,list,draft,simulator,sales:{sale},providers:{provider:{activo:true,nombre:'Proveedor'}},
    inventory:{P:{general:8,enCompra:7,stockFlowRevision:1}},orders};
}

test('Exterior admite saldo único y suma únicamente las dos unidades recibidas',()=>{
  const input=compra(), before=structuredClone(input);
  const result=Plan.plan(input);
  const stock=result.records.find(r=>r.path==='sisventas/inventario_operativo/P').after;
  assert.equal(stock.general,10);
  assert.equal(stock.enCompra,7);
  assert.equal(stock.stockFlowRevision,2);
  assert.deepEqual(input,before);
});

function rechaza(cambio) {
  const input=compra();
  cambio(input.inventory.P);
  const before=structuredClone(input);
  assert.throws(()=>Plan.plan(input),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
  assert.deepEqual(input,before);
}

for (const campo of ['reservado','consumido','asignaciones','rendicionesOT']) {
  const valores = ['reservado','consumido'].includes(campo) ? [0,1] : [0,{}];
  for (const valor of valores) {
    test('Exterior rechaza '+campo+' presente con '+JSON.stringify(valor),()=>{
      rechaza(stock=>{stock[campo]=valor;});
    });
  }
}
test('Exterior rechaza inventario existente sin stockFlowRevision',()=>{
  rechaza(stock=>{delete stock.stockFlowRevision;});
});
