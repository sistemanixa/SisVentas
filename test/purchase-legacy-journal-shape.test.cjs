'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const Shape=require('../cotizador/commercial-models/purchase-legacy-journal-shape.v1');
const H=require('./helpers/purchase-split-local-fixture.cjs');
const Flow=H.source('test/helpers/purchase-planned-flow.cjs');
const Business=H.source('cotizador/purchase-business-planner.js');
const F=H.source('cotizador/sale-financial-dependencies-model.js');
const review={code:'SV_PURCHASE_LEGACY_JOURNAL_REVIEW',statusCode:409};

async function partialReceipt(decorate){
  const seed=H.recoveryFixture();
  if(decorate)decorate(seed.originals.ordenes[seed.orderKey]);
  const flow=await Flow(seed.originals);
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

test('conserva la imagen de orden manual y el enlace de orden local al archivar movement.item',async()=>{
  const image='data:image/jpeg;base64,'+'A'.repeat(8192);
  const providerLink='https://example.invalid/producto-original';
  const {records,order,receiptId}=await partialReceipt(record=>{
    Object.assign(record.items[0],{imagenUrl:image});
    Object.assign(record.items[1],{proveedorUrl:providerLink,precioOrigenUSD:14.125});
    for(const movement of record.recepcionPendiente.movements){
      movement.item=structuredClone(record.items[movement.index]);
    }
  });
  Shape.validateRecords(records);
  const [manual,local]=order.after.recuperacionesCompra[receiptId].journal.movements;
  assert.equal(manual.item.imagenUrl,image);
  assert.equal(local.item.proveedorUrl,providerLink);
  assert.equal(local.item.precioOrigenUSD,14.125);
  for(const field of ['imagenUrl','proveedorUrl']){
    assert(Shape.scalarPaths('receipt').some(leaf=>leaf.parts.at(-1)===field&&leaf.mode==='delete'));
    assert(Shape.scalarPaths('receipt').some(leaf=>leaf.parts.at(-1)===field&&leaf.mode==='create'));
    assert(!Shape.scalarPaths('generation').some(leaf=>leaf.parts.at(-1)===field));
  }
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

const stamp=1796393000000,listKey='fixture_list',operation=listKey+'-'+stamp;
const legacySim={version:5,parameters:{shippingUSD:'20.125'},rows:[{qty:2,code:'P'}]};
const saleItem={cod:'P',productoKey:'product',qty:2,costoUnitarioCompra:10,
  garantiaConfig:{estado:'si',meses:12},correccionMaterialId:'mfix_'+'a'.repeat(32),correccionMaterialOTKey:'ot'};
const material={codigo:'P',productoKey:'product',linea:0,cantidadNecesaria:2,origenVentaItem:saleItem};
const audit={fecha:'05/12/2026',ts:stamp,usuario:'Operador ficticio',accion:'Cancelación ficticia',
  productos:[{codigo:'P',proveedor:'Local',costoUnitario:10}]};
function archiveRecord(action,journal,id=operation){
  const variant=Shape.variants[action],path='sisventas/'+variant.domain+'/'+listKey;
  const before={[variant.pending]:structuredClone(journal)};
  const after={recuperacionesCompra:{[id]:{schema:1,action,journal:structuredClone(journal),recuperadoEn:stamp+1}}};
  if(variant.retainPending)after[variant.pending]={...structuredClone(journal),estado:'completa'};
  return {path,before,after};
}

test('la generación conserva literalmente la orden planeada y sólo completa su estado',()=>{
  const operationId='legacy_generation_'+'a'.repeat(64);
  const journal={fecha:stamp,estado:'pendiente',ordenes:[{
    fbKey:'plan_fixture',generacionPendiente:true,fecha:'2026-12-05',
    items:[{productoKey:'product',cantidadOrdenada:2,sourceLine:'A:0',costoUnitario:10}]
  }]};
  const record=archiveRecord('generation',journal,operationId),before=structuredClone(record);
  Shape.validateRecords([record]);
  assert.deepEqual(record,before);
  assert(Shape.scalarPaths('generation').every(row=>row.mode==='create'));
  record.after.compraConfirmacion.ordenes[0].items[0].cantidadOrdenada=3;
  assert.throws(()=>Shape.validateRecords([record]),review);
});

test('el historial de aplicar exterior retiene USD, garantía y corrección sin normalizar snapshots',()=>{
  const journal={id:operation,before:legacySim,snapshot:{...legacySim,version:6,exteriorAppliedAt:stamp},changes:{},
    steps:[{key:'sale',path:'sisventas/ventas/sale',
      baseline:{items:[{...saleItem,costoUnitarioCompra:12}],total:121,subtotal:'100',descuento:0},
      codes:['P'],changes:{items:[saleItem],costoTotal:20,margenPct:50}}]};
  const record=archiveRecord('exterior-application',journal),original=structuredClone(record);
  Shape.validateRecords([record]);
  assert.deepEqual(record,original);
  assert.equal(record.after.recuperacionesCompra[operation].journal.before.parameters.shippingUSD,'20.125');
  journal.changes['comprobantesCompra/un_archivo']={data:'raw'};
  assert.throws(()=>Shape.validate('exterior-application',journal,{operationId:operation}),{
    ...review,path:'recuperacionesCompra.journal.changes.campo_no_admitido'
  });
});

test('la cancelación conserva cambios de lista y venta con formas distintas según su ruta',()=>{
  const journal={id:operation,stamp,actor:'Operador ficticio',locks:['A','B'],steps:[
    {path:'sisventas/listas_materiales/A',baseline:{simuladorParaguay:legacySim,estado:'preparacion'},
      changes:{items:[material],estado:'cancelada',audit:[audit],simuladorParaguay:null,
        preparacionExteriorEliminada:{simulador:legacySim,fecha:stamp,usuario:'Operador ficticio'}}},
    {path:'sisventas/ventas/sale',changes:{items:[saleItem],audit:{prior:audit},costoTotal:20,margenPct:-4}}
  ]};
  const record=archiveRecord('exterior-cancellation',journal),original=structuredClone(record);
  Shape.validateRecords([record]);
  assert.deepEqual(record,original);
  const leaves=Shape.scalarPaths('exterior-cancellation');
  assert(leaves.some(leaf=>leaf.parts.at(-1)==='shippingUSD'));
  assert(leaves.every(leaf=>!['object','array','audit-map'].includes(leaf.schema.type)));
  journal.steps[1].changes.simuladorParaguay=legacySim;
  assert.throws(()=>Shape.validate('exterior-cancellation',journal,{operationId:operation}),{
    ...review,path:'recuperacionesCompra.journal.steps.1.changes.simuladorParaguay'
  });
});

for(const value of [0,'12.75',null,undefined])test('venta compuesta y cinco ramas de materiales con porcentaje '+String(value),async()=>{
 const Manifest=require('../cotizador/purchase-scalar-manifest');
 const Op=require('../cotizador/operational-read-model');
 const snapshot={...saleItem,imagenUrl:'foto-ficticia',monedaOriginal:'USD',cotizacionTipo:'venta',precioUsdOriginal:0,cotizacionUsada:1250.25,descripcionPersonalizada:'Artículo ficticio',orden:1,precioActualizadoEn:0,precioVigencia:'vigente'};
 if(value!==undefined)snapshot.porcentajeVentaCompra=value;
 const row={...material,origenVentaItem:snapshot};
 const journal={id:operation,stamp,actor:'Operador ficticio',locks:['A'],steps:[
  {path:'sisventas/listas_materiales/A',baseline:{items:[row],estado:'preparacion'},changes:{items:[row],estado:'cancelada'}}
 ]};
 const record=archiveRecord('exterior-cancellation',journal);
 Shape.validateRecords([record]);
 const path=record.path;
 const rootsData={sisventas:{listas_materiales:{[listKey]:record.before}}};
 for(const root of require('../cotizador/sale-delete-target-index').roots){let obj=rootsData;for(const key of root.split('/'))obj=obj[key]??={};}
 const flow=await Flow(rootsData.sisventas);
 const {approval}=await require('../cotizador/purchase-approval-materializer').prepare({
  operationId:'fixture_archive_001',actorUid:'fixture_admin',authority:{role:'admin',permissionRevision:1,accessVersion:null},
  purpose:'purchase-costs',records:[{...record,before:flow.get(path)}],read:flow.read,stamp,approvalSchema:2
 });
 const wire=require('../js/core/purchase-approved-wire.v1').buildPatch(approval);
 const old=new Map(Object.values(approval.preconditions).map(c=>[c.path,c]));
 const plain=Manifest.diff(path,null,{items:[row]},4096);
 const targets=Manifest.diff(path,record.before,record.after,4096);
 const mirror=Op.summary('listas_materiales',{items:[row],...record.before,...record.after});
 assert.equal(mirror.cancelacionExteriorPendiente,true);
 assert(!Object.hasOwn(mirror,'recuperacionesCompra'));
 assert(!Object.hasOwn(mirror.items[0].origenVentaItem,'imagenUrl'));
 const roots=[['items',plain,true]];
 for(const field of ['baseline','changes']){
  roots.push(['cancelacionExteriorPendiente/steps/0/'+field+'/items',targets,false]);
  roots.push(['recuperacionesCompra/'+operation+'/journal/steps/0/'+field+'/items',targets,true]);
 }
 for(const [prefix,source,present] of roots){
  for(const field of ['imagenUrl','monedaOriginal','cotizacionTipo','precioUsdOriginal','cotizacionUsada','descripcionPersonalizada','orden','precioActualizadoEn','precioVigencia','porcentajeVentaCompra','garantiaConfig/meses','correccionMaterialId']){
   const expected=field.split('/').reduce((x,k)=>x?.[k],snapshot);
   const p=path+'/'+prefix+'/0/origenVentaItem/'+field;
   if(source===targets&&expected!=null){
    const {previousSlot,...condition}=old.get(p);
    assert.deepEqual(condition,present?{path:p,present:false}:{path:p,present:true,value:expected});
    assert.equal(wire[p],present?expected:null);
   }
   const rows=source.filter(t=>t.path===p);
   assert.equal(rows.length,expected==null?0:1,p);
   if(expected!=null)assert.deepEqual(rows[0],present?{path:p,present,value:expected}:{path:p,present:false});
  }
 }
});
