'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const Shape=require('../cotizador/commercial-models/purchase-legacy-journal-shape.v1');
const H=require('./helpers/purchase-split-local-fixture.cjs');
const Flow=H.source('test/helpers/purchase-planned-flow.cjs');
const Business=H.source('cotizador/purchase-business-planner.js');
const F=H.source('cotizador/sale-financial-dependencies-model.js');
const review={code:'SV_PURCHASE_LEGACY_JOURNAL_REVIEW',statusCode:409};

async function partialReceipt(){
  const seed=H.recoveryFixture(),flow=await Flow(seed.originals);
  const original=H.ORDER+seed.orderKey;
  const request={schema:1,operationId:H.recoveryId,actorUid:H.seller,role:'admin',permissionRevision:1,
    kind:'recover-journal',input:{target:'order',key:seed.orderKey,expectedHash:F.sourceDigest(flow.get(original))}};
  const plan=await Business.plan({request,read:flow.read,query:flow.query,actor:H.seller,stamp:Date.now()});
  return {records:plan.records,order:plan.records.find(row=>row.path===original),receiptId:seed.receiptId};
}

test('archiva el diario exacto de una recepción parcial modelada por el planificador real',async()=>{
  const {records,order,receiptId}=await partialReceipt();
  const before=structuredClone(records);
  assert.equal(Shape.validateRecords(records),records);
  assert.deepEqual(order.after.recuperacionesCompra[receiptId].journal,order.before.recepcionPendiente);
  assert.deepEqual(records,before);
});

test('rechaza campos RAW desconocidos en el diario antes y después sin recortar el original',async()=>{
  const {records,order,receiptId}=await partialReceipt();
  order.before.recepcionPendiente.movements[0].item.notInSchema=4;
  order.after.recuperacionesCompra[receiptId].journal.movements[0].item.notInSchema=4;
  const untouched=structuredClone(records);
  assert.throws(()=>Shape.validateRecords(records),{...review,path:'recuperacionesCompra.journal.movements.0.item.notInSchema'});
  assert.deepEqual(records,untouched);
});

test('rechaza cambios al archivo anterior, divergencia con el pendiente y eliminación incompleta',async()=>{
  const {records,order,receiptId}=await partialReceipt();
  const archived={schema:1,journal:{historical:'untouched'}};
  order.before.recuperacionesCompra={older:archived};
  order.after.recuperacionesCompra.older=structuredClone(archived);
  Shape.validateRecords(records);
  for(const mutate of [
    row=>{row.after.recuperacionesCompra.older.journal.historical='rewritten';},
    row=>{row.after.recuperacionesCompra[receiptId].journal.movements[0].qty+=1;},
    row=>{row.after.recepcionPendiente=structuredClone(row.before.recepcionPendiente);}
  ]){
    const copy=structuredClone(records);
    mutate(copy.find(row=>row.path===order.path));
    assert.throws(()=>Shape.validateRecords(copy),review);
  }
});

test('archiva la cancelación literal y conserva el mismo identificador histórico',()=>{
  const Legacy=H.source('cotizador/purchase-legacy-journal-recovery-plan.js'),stamp=100;
  const {records}=Legacy.plan({action:'cancellation',stamp,orderKey:'oc',operationId:'cancel_oc',
    order:{estado:'cancelada',cancelacionPendiente:true,items:[{productoKey:'X'}]},
    inventory:{X:{operaciones:{cancel_oc:stamp-1}}}});
  Shape.validateRecords(records);
  assert.equal(records[0].after.recuperacionesCompra.cancel_oc.journal,true);
  assert.throws(()=>Shape.validate('cancellation',{value:true}, {operationId:'cancel_oc'}),review);
  assert.throws(()=>Shape.validate('cancellation',true,{operationId:'r_100_test'}),review);
});

test('las rutas admisibles son hojas de originales, con dirección e identidad de variante',()=>{
  const receipt=Shape.scalarPaths('receipt'),cancel=Shape.scalarPaths('cancellation');
  for(const entry of [...receipt,...cancel]){
    assert.equal(entry.domain,'ordenes');
    assert(!['object','array'].includes(entry.schema.type));
    assert.equal(entry.parts[0]==='recuperacionesCompra',entry.mode==='create');
    assert(!entry.parts.includes('$other')&&!entry.parts.includes('$any'));
  }
  assert(receipt.some(row=>row.parts.join('/')==='recepcionPendiente/movements/$journalIndex/item/sourceLine'));
  assert(cancel.some(row=>row.parts.join('/')==='recuperacionesCompra/$legacyId/journal'&&row.schema.values[0]===true));
});
