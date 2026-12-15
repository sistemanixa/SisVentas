'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {create}=require('./helpers/arca-period-fixture.cjs');
test('emitidos USD conservan cotización y originales y convierten una sola vez',()=>{
 const {ctx}=create(),csv='Fecha de Emisión;Tipo de Comprobante;Número Desde;Nro. Doc. Receptor;Moneda;Tipo Cambio;Imp. Neto Gravado Total;Total IVA;Imp. Total\r\n04/12/2026;1;3;42;USD;1.645,00;100,00;21,00;121,00\r\n';
 for(const value of ['1.645','1645','1645,000000','1645.000000'])assert.equal(ctx.fvParsearCSV(csv.replace('1.645,00',value))[0].tipoCambio,1645);
 assert.throws(()=>ctx.fvParsearCSV(csv.replace('1.645,00','1.645,50abc')),/tipo de cambio/);
 const [r]=ctx.fvParsearCSV(csv);
 for(const moneda of ['US$','U$S'])assert.equal(ctx.fvMontoFirmado({...r,moneda},'total'),199045);
 assert.equal(ctx.fvMontoFirmado({...r,moneda:'US'},'total'),121);
 assert.equal(r.tipoCambio,1645);assert.equal(ctx.fvMontoFirmado(r,'total'),199045);assert.equal(ctx.fvMontoFirmado(r,'neto'),164500);assert.equal(ctx.fvMontoFirmado(r,'totalIVA'),34545);
 assert.equal(ctx.fvMontoFirmado({...r,tipo:'3'},'total'),-199045);assert.equal(r.total,121);
 assert.equal(ctx.fvMontoFirmado({...r,moneda:'$'},'total'),121);
 assert.throws(()=>ctx.fvParsearCSV(csv.replace('1.645,00','')),/tipo de cambio/);
 assert.equal(ctx.fvParsearCSV(csv.replace('1.645,00','1655.25'))[0].tipoCambio,1655.25);
});
const src=fs.readFileSync('js/modules/purchase-orders.js','utf8');
test('el resumen de preparación completa solo precios locales ausentes, sin tocar el borrador',()=>{
 const product={key:'p',providers:[{proveedorKey:'ext',exterior:true,costo:20},{proveedorKey:'loc',exterior:false,costo:50}]};
 const ctx={window:{prodData:{p:product}},isLabor:()=>false,catalogProduct:p=>p};
 vm.runInNewContext(src.slice(src.indexOf('  function liveSavingsPreview('),src.indexOf('  function purchaseListDates(')),ctx);
 const row={productKey:'p',qty:2,method:'exterior'},sim={complete:true,extras:[row],result:{orderTotal:65}};
 assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(sim)).savingARS,35);
 assert.equal(row.localReference,undefined);
 row.localReference={amount:60,currency:'ARS'};assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(sim)).savingARS,55);
 delete row.localReference;product.providers.pop();assert.equal(ctx.purchaseLocalSavings(ctx.liveSavingsPreview(sim)).missing,1);
});
test('preparar no ofrece ni ejecuta la separación manual',()=>{
 assert.doesNotMatch(fs.readFileSync('js/modules/exterior-preparation.js','utf8'),/data-joint-separate|Separar compra|ctx\.ungroup|maySeparate/);
 assert.doesNotMatch(fs.readFileSync('js/modules/paraguay-planner.js','utf8'),/data-joint-separate|Separar ventas de esta compra|ctx\.ungroup/);
 assert.doesNotMatch(src,/ungroupJointPurchase/);
});