'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Port = require('../scripts/lib/purchase-exterior-close-inventory-port.cjs');

function snapshot(value) {
  return {
    child(path) {
      return snapshot(String(path).split('/').filter(Boolean).reduce((row, part) => row?.[part], value));
    },
    val() { return value ?? null; },
    exists() { return value !== undefined && value !== null; },
    hasChildren() { return !!value && typeof value === 'object' && Object.keys(value).length > 0; },
    isNumber() { return typeof value === 'number'; },
    isString() { return typeof value === 'string'; }
  };
}

const inv = Port.inventory({receipt:'receipt', record:'record', target:'target', intent:'intent',
  relative:'relative', sourceOld:'sourceOld'});
const group = Port.group({receipt:'receipt', group:'group', record:'record', sourceOld:'sourceOld',
  sourceNew:'sourceNew', post:'post', intent:'intent'});
const line = Port.line({receipt:'receipt', group:'group', line:'row'});
const assignment = Port.assignment({group:'group', assignment:'assignment', sourceOld:'sourceOld', sourceNew:'sourceNew'});
const assignmentLine = Port.assignmentLine({receipt:'receipt', group:'group', assignment:'assignment', line:'row'});
const priceLinks = Port.priceLinks({receipt:'receipt', price:'price'});
const op = 'operation_123', stamp = 200000, u = n => ({n,d:1}), micro = q => q * 1000000;
function fixture() {
  const path = 'sisventas/inventario_operativo/P', key = 'P';
  const record = {slot:3, inventorySlot:0, domain:'inventario_operativo', key, path};
  const sales = {saleA:{id:'V-A'},saleB:{id:'V-B'}};
  const old = {general:10,enCompra:6,stockFlowRevision:1};
  const next = {general:17,enCompra:6,stockFlowRevision:2,_svReadOperation:op,_svPurchaseOperation:op,costoReferenciaStock:{unit:10.6,order:'ORD0',number:'ORD0',stamp,receipt:op,basis:'costo_final_con_gastos'}};
  const closingPrices = [
    {ventaKey:'saleA',existingDecimal:u(2),receivedDecimal:u(1),orderSlot:2,lotCents:600},
    {ventaKey:'saleB',existingDecimal:u(1),receivedDecimal:u(0)},
    {extraIndex:0,receivedDecimal:u(2),orderSlot:0,lotCents:2000},
    {extraIndex:1,receivedDecimal:u(1),orderSlot:1,lotCents:1200},
    {extraIndex:2,receivedDecimal:u(3),orderSlot:0,lotCents:3300}
  ].map((p,slot)=>({...p,slot,inventorySlot:0,inventoryLineSlot:slot,productKey:key}));
  const orders = [{slot:0,orderKey:'ORD0'}, {slot:1,orderKey:'ORD1'}];
  const rows = [
    [2,1,0,0,0],[3,1,0,0,0],[3,1,2,2,2000],[3,1,3,2,2000],[3,1,6,5,5300]
  ].map(([e,r,x,q,lot],slot)=>({slot,priceSlot:slot,prefixExistingMicro:micro(e),prefixSaleReceivedMicro:micro(r),
    prefixExtraReceivedMicro:micro(x),prefixReferenceQuantityMicro:micro(q),prefixReferenceLotCents:lot}));
  const entry = {slot:0,recordSlot:3,productKey:key,path,beforeGeneralMicro:micro(10),beforeStockFlowRevision:1,
    afterGeneralMicro:micro(17),afterStockFlowRevision:2,existingMicro:micro(3),saleReceivedMicro:micro(1),
    extraReceivedMicro:micro(6),lastLineSlot:4,lines:rows,
    lastExtraLineSlot:4,referenceOrderSlot:0,referenceQuantityMicro:micro(5),referenceLotCents:5300};
  return {
    root:{sisventas:{ventas:sales}},post:{sisventas:{ordenes:{ORD0:{origen:'extra_stock',estado:'recibida'},ORD1:{origen:'extra_stock',estado:'recibida'}}}},
    now:stamp,receipt:{stamp,closingPrices,inventory:[entry],orders},record,group:entry,sourceOld:old,sourceNew:next,intent:{operationId:op}
  };
}
function validate(expression, f, additional = {}) {
  const input = {...f,...additional};
  const variables = Object.keys(input);
  const emitted = expression.replaceAll('.matches(/', '.match(/');
  return Function(...variables, 'return ' + emitted)(...variables.map(k => ['now','relative'].includes(k) ? input[k] : snapshot(input[k])));
}

test('agrupa dos ventas y referencia sólo el mismo SKU de la última orden de extras',()=>{
  const f=fixture();
  assert.equal(validate(group,f),true);
  for(const price of f.receipt.closingPrices)assert.equal(validate(priceLinks,f,{price}),true);
  for(const row of f.group.lines)assert.equal(validate(line,f,{row}),true);
  assert.equal(f.sourceNew.general,17);assert.equal(f.sourceNew.enCompra,6);assert.equal(f.sourceNew.stockFlowRevision,2);assert.equal(f.sourceNew.costoReferenciaStock.unit,10.6);assert.equal(Object.hasOwn(f.group,'assignments'),false);
});

test('rechaza saltos en prefijos, enlaces a otro SKU y una orden anterior como última referencia',()=>{
  const f=fixture();
  let row={...f.group.lines[3],prefixReferenceLotCents:3200};
  assert.equal(validate(line,f,{row}),false);
  f.receipt.closingPrices[2].productKey='otro';
  assert.equal(validate(priceLinks,f,{price:f.receipt.closingPrices[2]}),false);
  f.receipt.closingPrices[2].productKey='P';
  f.group.lastExtraLineSlot=2;
  f.receipt.closingPrices[2].extraIndex=1;
  assert.equal(validate(line,f,{row:f.group.lines[4]}),false);
  // Independently of positions, the source extraIndex must be the latest.
  f.group.lastExtraLineSlot=4;
  f.receipt.closingPrices[3].extraIndex=9;
  assert.equal(validate(line,f,{row:f.group.lines[3]}),false);
});

test('rechaza hojas legacy y enlaces de asignación; conserva pendiente',()=>{const f=fixture();for(const rel of ['reservado','consumido','asignaciones/saleA/reservado','enCompra'])assert.equal(validate(inv,f,{relative:rel,target:{value:0}}),false);for(const field of ['assignmentSlot','assignmentLineSlot'])assert.equal(validate(priceLinks,f,{price:{...f.receipt.closingPrices[0],[field]:0}}),false);assert.equal(f.sourceNew.enCompra,f.sourceOld.enCompra);assert.equal(validate(inv,f,{relative:'stockFlowRevision',target:{value:2}}),true);});

test('impide modificar los cargos de inventario y valida marcador de operación, vigencia y costo exacto',()=>{
  let f=fixture();
  f.sourceNew.general=18;
  assert.equal(validate(group,f),false);
  f=fixture(); f.sourceNew.enCompra=7;
  assert.equal(validate(group,f),false);
  f=fixture(); f.sourceNew.costoReferenciaStock.unit=12;
  assert.equal(validate(group,f),false);
  f=fixture(); f.sourceNew._svReadOperation='stale';
  assert.equal(validate(group,f),false);
  f=fixture(); f.now=stamp+60001;
  assert.equal(validate(group,f),false);
  f=fixture(); f.sourceOld.operaciones={[op]:stamp};
  assert.equal(validate(group,f),false);
  f=fixture();
  for(const field of ['_svReadOperation','_svPurchaseOperation']){const missing=fixture();delete missing.sourceNew[field];assert.equal(validate(group,missing),false);const replay=fixture();replay.sourceOld[field]=op;assert.equal(validate(group,replay),false);}assert.equal(Object.hasOwn(f.sourceNew,'operaciones'),false);assert.equal(validate(inv,f,{relative:'general',target:{value:17}}),true);
  assert.equal(validate(inv,f,{relative:'operaciones/otra_operacion',target:{value:stamp}}),false);
});

test('un producto nuevo de stock inicia ceros y reserva ninguna venta',()=>{
  const f=fixture(),changed=f.group,p=f.receipt.closingPrices[4];
  Object.assign(changed,{beforeGeneralMicro:0,beforeStockFlowRevision:0,afterGeneralMicro:micro(3),afterStockFlowRevision:1,
    existingMicro:0,saleReceivedMicro:0,extraReceivedMicro:micro(3),lastLineSlot:0,lastExtraLineSlot:0,
    referenceQuantityMicro:micro(3),referenceLotCents:3300,
    lines:[{slot:0,priceSlot:0,prefixExistingMicro:0,prefixSaleReceivedMicro:0,prefixExtraReceivedMicro:micro(3),
      prefixReferenceQuantityMicro:micro(3),prefixReferenceLotCents:3300}]});
  f.receipt.closingPrices=[{...p,slot:0,inventoryLineSlot:0}];
  f.sourceOld=null;
  f.sourceNew={general:3,stockFlowRevision:1,_svReadOperation:op,_svPurchaseOperation:op,costoReferenciaStock:{
    order:'ORD0',number:'ORD0',unit:11,stamp,receipt:op,basis:'costo_final_con_gastos'
  }};
  assert.equal(validate(group,f),true);
  assert.equal(validate(line,f,{row:changed.lines[0]}),true);
  assert.equal(validate(priceLinks,f,{price:f.receipt.closingPrices[0]}),true);
  assert.equal(validate(inv,f,{relative:'stockFlowRevision',target:{value:1}}),true);
  assert.equal(validate(inv,f,{relative:'consumido',target:{value:1}}),false);
});

test('recepción sólo para venta suma sin reservas y conserva costo de referencia',()=>{const f=fixture();f.receipt.closingPrices.splice(2);f.group.lines.splice(2);Object.assign(f.group,{lastLineSlot:1,lastExtraLineSlot:-1,extraReceivedMicro:0,afterGeneralMicro:micro(11)});for(const field of ['referenceOrderSlot','referenceQuantityMicro','referenceLotCents'])delete f.group[field];f.sourceNew.general=11;f.sourceOld.costoReferenciaStock=f.sourceNew.costoReferenciaStock;assert.equal(validate(group,f),true);assert.equal(validate(inv,f,{relative:'costoReferenciaStock/unit',target:{value:123}}),false);for(const row of f.group.lines)assert.equal(validate(line,f,{row}),true);f.group.referenceQuantityMicro=0;assert.equal(validate(group,f),false);});
