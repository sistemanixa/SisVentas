'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Stock=require('../js/core/stock-clean.v1');

function entrega(stock,id,quantity) {
  return Stock.plan({operationId:id,otKey:'OT-'+id,expectedOTRevision:1,kind:'delivery',
    rows:{0:{productoKey:'P',vendida:quantity,entregada:0,instalada:0}},
    stocks:{P:stock},lines:[{rowKey:'0',productKey:'P',quantity}]});
}
// Barrera de lectura en memoria. No reproduce el mecanismo de escritura de Firebase.
for(const saldo of [5,7]) for(const primera of ['A','B']) {
  test('saldo '+saldo+' con dos entregas concurrentes, primero '+primera,async()=>{
    const cantidades={A:4,B:3}, segunda=primera==='A'?'B':'A';
    const inicial=Object.freeze({general:saldo,revision:8});
    const planes=Object.fromEntries(await Promise.all(['A','B'].map(async id=>{
      const lectura=structuredClone(inicial);
      await Promise.resolve();
      return [id,entrega(lectura,id,cantidades[id])];
    })));
    for(const plan of Object.values(planes)) {
      const stock=plan.certificate.groups[0].stock;
      assert.equal(stock.beforeRevision,8);
      assert.equal(plan.stocks.P.revision,9);
      assert.equal(stock.beforeGeneral,saldo);
    }
    const vigente=planes[primera].stocks.P;
    assert.equal(vigente.general,saldo-cantidades[primera]);
    assert.notEqual(planes[segunda].certificate.groups[0].stock.beforeRevision,vigente.revision);
    const recalcular=()=>entrega(vigente,segunda,cantidades[segunda]);
    if(saldo===5) {
      assert.throws(recalcular,{code:'SV_STOCK_CLEAN_INSUFFICIENT'});
      assert.deepEqual(vigente,{general:5-cantidades[primera],revision:9});
    } else {
      assert.deepEqual(recalcular().stocks.P,{general:0,revision:10});
    }
  });
}
