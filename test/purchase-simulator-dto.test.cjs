'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const DTO=require('../js/core/purchase-simulator-dto.v1');
const ServerDTO=require('../cotizador/commercial-models/purchase-simulator-dto.v1');
const Split=require('../js/core/purchase-split-model');
const Preparation=require('../js/modules/exterior-preparation');
const PurchasePDF=require('../js/modules/purchase-pdf-import');

function realRows(){
  const file=fs.readFileSync(path.join(__dirname,'../js/modules/purchase-orders.js'),'utf8');
  const begin=file.indexOf('    var materialRows=',file.indexOf('window.ocAbrirSimuladorParaguay ='));
  const end=file.indexOf('    if(!window.SVPurchasePDF)',begin);
  assert.ok(begin>0&&end>begin);
  const reference=Preparation.currentLocalReference([
    {activo:true,exterior:false,costo:3210,proveedorKey:'local',nombre:'Local ficticio',actualizado:'2026-12-05'}
  ],1796410000000,'u');
  const item={
    linea:'A:0',productoKey:'producto',codigo:'P-01',descripcion:'Producto ficticio',
    costoUnitario:3600,proveedorKey:'paraguay',proveedor:'Paraguay ficticio',
    cantidadNecesaria:4,usarExistente:1,cantidadComprar:3,incluir:true,sourceListId:'A',saleLabel:'Venta A',
    localReference:reference,referenciaCompra:{amount:2,currency:'USD',providerKey:'paraguay',date:'2026-12-05'},
    origenVentaItem:{qty:4,costoUnitarioAntesPreparacion:3000}
  };
  const ctx={
    list:{items:[item]},gatheredView:null,isPurchasableMaterialItem:()=>true,providerMaster:()=>null,findProduct:()=>({proveedores:[{
      proveedorKey:'paraguay',nombre:'Paraguay ficticio',monedaOriginal:'USD',precioOriginal:2,actualizado:'2026-12-05'
    }]}),window:{obtenerCostoItemVenta:()=>12000}
  };
  return JSON.parse(vm.runInNewContext(file.slice(begin,end)+'\nJSON.stringify(rows);',ctx));
}
function simulation(){
  const draft=Preparation.initialize({
    rows:realRows(),initial:{baseline:12000,revenue:23000},
    saved:{version:6,parameters:{payment:'USDT',usdt:'1.650e3',usdtPerUsd:'1.02',logisticsARS:'0',fee:'',balance:0}}
  },{usd:1645});
  const row=draft.rows[0];
  row.agreed='2.05';
  row.requestedQty='3';
  const extra={key:'extra-1',productKey:'extra',code:'P-02',description:'Extra ficticio',destination:'stock',qty:'2'};
  Preparation.selectProvider(extra,{proveedorKey:'paraguay',nombre:'Paraguay ficticio',exterior:true,usd:3});
  draft.extras.push(extra);
  return Preparation.calculateDraft(draft);
}

test('la salida exacta de ocAbrirSimuladorParaguay y calculateDraft conserva formas y valores',()=>{
  const sim=simulation(),before=structuredClone(sim);
  assert.equal(sim.rows[0].sourceLine,'A:0');
  assert.equal(sim.rows[0].agreed,'2.05');
  assert.equal(sim.rows[0].requestedQty,'3');
  assert.equal(sim.extras[0].qty,'2');
  assert.equal(sim.parameters.fee,'');
  assert.equal(sim.parameters.usdt,'1.650e3');
  assert.equal(sim.rows[0].localReference.basis,'current');
  assert.equal(sim.result.purchaseBreakdown.length,2);
  assert.strictEqual(DTO.validate(sim),sim);
  assert.strictEqual(ServerDTO.validate(sim),sim);
  assert.deepEqual(sim,before);
});

test('un historial de revisión del PDF conserva el resultado real del lector y el precio aceptado',()=>{
  const sim=simulation(),row=sim.rows[0];
  const source=PurchasePDF.parseResult(JSON.stringify({items:[{
    id:0,unit:null,qty:2,currency:'PYG',description:'Modelo leído',note:'Moneda distinta'
  }]}),[row])[0];
  const change={key:row.key,before:row.agreed,after:5,currency:'USD',code:row.code,source};
  const draft=Preparation.revisePDF(sim,[change]);
  const saved={...Preparation.calculateDraft(draft),updatedAt:1796410000000,updatedBy:'u',
    importHistory:[{documentId:'a'.repeat(64),name:'Factura.pdf',at:1796410000000,by:'u',changes:[change]}]};
  assert.equal(saved.rows[0].manualPrice,true);
  assert.equal(saved.importHistory[0].changes[0].source.unit,null);
  assert.strictEqual(DTO.validate(saved),saved);
  assert.throws(()=>DTO.validate({...saved,pdfImport:{data:'inexistente'}}),{path:'simuladorParaguay.pdfImport'});
});

test('Split.resolve de venta y stock mantienen referencias y revisión técnica del simulador v6',()=>{
  const sources=['A','B'].map(listId=>({listId,ventaFbKey:'venta'+listId,revenue:100,baseline:40}));
  const joint={origen:'conjunta',estado:'preparacion',_svReadRevision:1,_svReadOperation:'orig-op-2026',
    sources,simuladorParaguay:simulation()};
  Object.assign(joint.simuladorParaguay.parameters,{usdMode:'manual',usdtExchange:'belo'});
  const children=Object.fromEntries(sources.map(entry=>[entry.listId,{
    estado:'preparacion',ventaFbKey:entry.ventaFbKey,compraConjuntaId:'conjunta',
    _svReadRevision:2,_svReadOperation:'child-op-2026',items:[{productoKey:'producto',linea:0,proveedorKey:'paraguay'}]
  }]));
  const operationId='corte-2026';
  const plan=Split.plan({jointKey:'conjunta',joint,children,operationId});
  const separated={...joint,estado:'cancelada',desagrupada:true,
    _svReadRevision:plan.manifest.revision,_svReadOperation:operationId,splitManifest:plan.manifest};
  const detached={...children.A,compraConjuntaId:null,
    splitBase:plan.patches['sisventas/listas_materiales/A/splitBase'],simuladorParaguay:{exteriorAppliedAt:1796410000000}};
  const sale=Split.resolve({childKey:'A',child:detached,joint:separated}).value.simuladorParaguay;
  const stock=Split.resolve({childKey:plan.manifest.stockKey,joint:separated,child:{
    origen:'stock_paraguay',_svReadRevision:1,_svReadOperation:operationId,splitBase:plan.stockBase
  }}).value.simuladorParaguay;
  assert.equal(sale.rows[0].sourceLine,'0');
  assert.equal(sale.exteriorAppliedAt,1796410000000);
  assert.equal(stock.extras.length,1);
  for(const sim of [sale,stock]){
    assert.equal(sim.parameters.usdMode,'manual');
    assert.equal(sim.parameters.usdtExchange,'belo');
    assert.equal(sim.materializedSplitBaseId,operationId);
    assert.equal(sim.materializedSplitBaseRevision,2);
    assert.strictEqual(DTO.validate(sim),sim);
  }
});

test('acepta null histórico explícito y los campos elididos por RTDB',()=>{
  const sim=simulation();
  sim.rows[0].localReference=null;
  sim.rows[0].reference=null;
  sim.rows[0].baselinePart=null;
  sim.result.margin=null;
  DTO.validate(sim);
  delete sim.rows[0].localReference;
  delete sim.result.margin;
  delete sim.extras;
  delete sim.pending;
  DTO.validate(sim);
  DTO.validate(Object.assign(Object.create(null),{version:6,parameters:Object.create(null),complete:false}));
});

for(const [path,mutate] of [
 ['simuladorParaguay.extra',s=>s.extra={}],
 ['simuladorParaguay.parameters.usd',s=>s.parameters.usd={amount:1}],
 ['simuladorParaguay.parameters.usdt',s=>s.parameters.usdt='sin determinar'],
 ['simuladorParaguay.rows[0].reference.extra',s=>s.rows[0].reference.extra=2],
 ['simuladorParaguay.rows[0].localReference.amount',s=>s.rows[0].localReference.amount=Infinity],
 ['simuladorParaguay.result.purchaseBreakdown[0].total',s=>s.result.purchaseBreakdown[0].total='12'],
 ['simuladorParaguay.result.onsiteAllocation[0]',s=>s.result.onsiteAllocation=[{}]],
 ['simuladorParaguay.rows',s=>{s.rows.length=3;}],
 ['simuladorParaguay.rows[0]',s=>{s.rows=new Array(2);s.rows[1]={};s.rows.extra={};}],
 ['simuladorParaguay.rows',s=>{s.rows.extra=1;}],
 ['simuladorParaguay.extras[0]',s=>{s.extras[0]=Object.create({key:'inherited'});}],
 ['simuladorParaguay.parameters.__proto__',s=>Object.defineProperty(s.parameters,'__proto__',{enumerable:true,value:{}})],
 ['simuladorParaguay.materializedSplitBaseRevision',s=>s.materializedSplitBaseRevision='2'],
 ['simuladorParaguay.version',s=>s.version=5]
])test('rechaza '+path+' sin cambiar la preparación',()=>{
  const sim=simulation();
  mutate(sim);
  assert.throws(()=>DTO.validate(sim),{code:'SV_PURCHASE_SIMULATOR_DTO',path});
});

test('no lee getters ni incluye campos no serializables en el esquema',()=>{
  const sim=simulation();
  Object.defineProperty(sim.rows[0],'qty',{enumerable:true,get(){assert.fail('Getter ejecutado');}});
  assert.throws(()=>DTO.validate(sim),{code:'SV_PURCHASE_SIMULATOR_DTO',path:'simuladorParaguay.rows[0].qty'});
  assert.deepEqual(DTO.shape,JSON.parse(JSON.stringify(DTO.shape)));
  assert.ok(Object.isFrozen(DTO.shape.fields.parameters.fields));
  const client=fs.readFileSync(path.join(__dirname,'../js/core/purchase-simulator-dto.v1.js'));
  const server=fs.readFileSync(path.join(__dirname,'../cotizador/commercial-models/purchase-simulator-dto.v1.js'));
  assert.deepEqual(client,server);
});
