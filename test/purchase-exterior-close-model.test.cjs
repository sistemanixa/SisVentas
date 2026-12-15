'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Quote=require('../js/core/purchase-exterior-close-money.v1');
const Plan=require('../js/core/purchase-exterior-close-plan.v1');
const Money=require('../js/core/commercial-money.v1');
function setup(count=1,{withStock=true,payment='USD'}={}){
 const base={listKey:'list',operationId:'operation_exterior',expectedDraftRevision:2,actorUid:'demo',stamp:100,date:'2026-12-05'};
 const parameters={payment,usd:'1621.25',remoteTotalARS:'80115.27',extraLogisticsUSD:withStock?'12.50':'0'};
 if(payment==='USDT')Object.assign(parameters,{usdt:'1580.21',usdtPerUsd:'1.005',fee:'1.25',balance:'27.25',historic:'1420.40',valuation:'historic'});
 const rows=[],items=[],saleItems=[],inventory={};
 for(let index=0;index<count;index++){
  const productKey='P'+index;rows.push({productKey,code:productKey,sourceLine:index,method:'exterior',providerKey:'provider',provider:'Proveedor',needed:3,existing:1,qty:2,agreed:'23.75'});
  items.push({linea:index,productoKey:productKey,codigo:productKey,cantidadNecesaria:3,descripcion:'Producto '+index});
  saleItems.push({productoKey:productKey,cod:productKey,qty:3,punit:910,sub:2730,costoUnitarioPresupuestado:157.25,costoTotalPresupuestado:471.75});
  inventory[productKey]={general:2,enCompra:3,stockFlowRevision:1,operaciones:{pasada:50}};
 }
 const extras=withStock?[{productKey:'PX',code:'PX',description:'Extra',qty:2,agreed:'36.32',method:'exterior',providerKey:'provider',provider:'Proveedor'}]:[];
 if(withStock)inventory.PX=null;
 const simulator={version:6,chosen:'remote',complete:true,rows,extras,parameters};
 const list={fbKey:'list',estado:'preparacion',origen:'venta',ventaFbKey:'sale',items};
 const draft={schema:1,flow:'exterior-direct',status:'draft',revision:2,operationId:'draft-id',simulator};
 const sale={id:'V1',cliente:'Ficticio',items:saleItems,total:count*2730,subtotal:count*2730,descuento:0,iva:0,pagos:[{id:'keep'}],comisionados:['x']};
 const orders=Object.fromEntries(Plan.orderKeysFor({...base,list,simulator}).map(id=>[id,null]));
 return {...base,list,draft,simulator,sales:{sale},providers:{provider:{activo:true,nombre:'Proveedor'}},inventory,orders};
}
test('cierre único suma sólo lo recibido al saldo y preserva extras, costos reales, PVP/OT/pagos',()=>{
 const input=setup(),before=structuredClone(input),result=Plan.plan(input);
 assert.deepEqual(input,before);assert.equal(result.schema,4);assert.equal(result.kind,'exterior-close');
 assert.equal(result.receipt.committed,true);
 const at=path=>result.records.find(r=>r.path===path).after;
 const inv=at('sisventas/inventario_operativo/P0'),extra=at('sisventas/inventario_operativo/PX'),sale=at('sisventas/ventas/sale'),list=at('sisventas/listas_materiales/list');
 assert.deepEqual([inv.general,inv.enCompra,inv.stockFlowRevision],[4,3,2]);
 assert.deepEqual(inv.operaciones,before.inventory.P0.operaciones);
 for(const field of ['reservado','consumido','asignaciones','rendicionesOT'])assert.equal(Object.hasOwn(inv,field),false);
 assert.equal(extra.general,2);assert.equal(extra.stockFlowRevision,1);assert.equal(Object.hasOwn(extra,'reservado'),false);assert.equal(extra.enCompra,before.inventory.PX?.enCompra);
 assert.equal(sale.total,before.sales.sale.total);assert.deepEqual(sale.pagos,before.sales.sale.pagos);
 assert.deepEqual(sale.comisionados,before.sales.sale.comisionados);
 assert.equal(sale.items[0].costoUnitarioPresupuestado,157.25);assert.equal(sale.items[0].costoTotalPresupuestado,471.75);
 assert.equal(sale.items[0].cantidadCompraReal,2);assert.equal(sale.items[0].origenCompra,'Exterior');
 assert.equal(sale.costoTotal,Money.sum([157.25,result.certificate.money.rows[0].landedCents/100]));assert.equal(list.estado,'cerrada');
 assert.equal(result.draftPath,'sv_purchase_exterior_drafts/list');
 assert.equal(result.draftAfter.status,'committed');assert.equal(result.draftAfter.revision,3);
 assert.equal(result.draftAfter.operationId,input.operationId);
 assert.equal(Object.hasOwn(list,'exteriorDirectDraft'),false);
 assert.equal(result.records.some(r=>r.path===result.draftPath),false);
 assert.ok(!Object.keys(result.patch).some(k=>k.includes('exteriorDirectDraft')||k===result.draftPath));
 assert.equal(result.records.filter(r=>r.path.startsWith('sisventas/ordenes/')).length,2);
 assert.deepEqual(result.inverseDelta['sisventas/inventario_operativo/P0'].find(r=>r.path==='general'),{path:'general',present:true,oldValue:2});
 assert.equal(result.patch['sisventas/inventario_operativo/P0/enCompra'],undefined);
});
test('61 products share one order and justify exact logistics/FX under the 64-record boundary',()=>{
 for(const payment of ['USD','USDT']){
  const input=setup(61,{withStock:false,payment}),result=Plan.plan(input),cert=result.certificate.money;
  assert.equal(result.records.length,64);
  assert.equal(cert.general.rows.length,61);
  assert.equal(cert.general.rows.reduce((s,row)=>s+row.cents,0),cert.general.totalCents);
  const terminal=cert.general.rows.at(-1);
  assert.equal(terminal.prefixWeight,cert.general.weightTotal);assert.equal(terminal.prefixBonus,cert.general.residual);
  if(payment==='USDT')assert.ok(cert.exchange.effective.n>0);
 }
});
test('prorrateo al centavo deja los residuos en orden determinista y extras separados',()=>{
 const t=setup(),q=Quote.quote({...t.simulator,parameters:{payment:'USD',usd:1,remoteTotalARS:'0.03',extraLogisticsUSD:'0.01'},
   rows:[{method:'exterior',qty:1,agreed:'1'},{method:'exterior',qty:1,agreed:'1'}],
   extras:[{method:'exterior',qty:1,agreed:'1'},{method:'exterior',qty:1,agreed:'1'}]});
 assert.deepEqual(q.general.rows.map(r=>r.cents),[1,1,1,0]);assert.deepEqual(q.extras.rows.map(r=>r.cents),[1,0]);
 assert.equal(q.general.threshold.slot,2);assert.equal(q.extras.threshold.slot,2);
});
test('stock existente no entra como mercadería ni modifica un renglón que no se compró',()=>{
 const input=setup(1,{withStock:false}), row=input.simulator.rows[0];Object.assign(row,{method:'stock',existing:3,qty:0});
 input.inventory.P0.general=3;input.orders={};
 const before=structuredClone(input),result=Plan.plan(input),sale=result.records.find(x=>x.path==='sisventas/ventas/sale').after;
 assert.equal(result.records.some(x=>x.path.startsWith('sisventas/inventario_operativo/')),false);
 assert.equal(Object.keys(result.patch).some(x=>x.startsWith('sisventas/inventario_operativo/')),false);
 assert.deepEqual(input,before);
 assert.deepEqual([input.inventory.P0.general,input.inventory.P0.enCompra,input.inventory.P0.stockFlowRevision],[3,3,1]);
 assert.deepEqual(sale.items,input.sales.sale.items);
 for(const field of ['subtotal','total','iva','pagos','comisionados'])assert.deepEqual(sale[field],before.sales.sale[field],field);
 assert.equal(sale.items[0].origenCompra,undefined);
});
test('falta, doble línea, originales aplicados, cantidades no representables y repetición se rechazan',()=>{
 const mutations=[
  x=>x.simulator.rows[0].needed=1,x=>x.simulator.rows.push({...x.simulator.rows[0]}),
  x=>x.inventory.P0.stockFlowRevision=-1,x=>x.list.aplicacionExteriorId='hist',
  x=>x.sales.sale.items[0].cantidadCompraReal=1,x=>x.simulator.rows[0].agreed='0.1234567',
  x=>x.inventory.P0.operaciones[x.operationId]=100,x=>x.draft.revision=3,
  x=>x.orders[Object.keys(x.orders)[0]]={estado:'recibida'},x=>x.simulator.rows[0].productKey='otro'
 ];
 for(const mutate of mutations){const x=setup();mutate(x);const before=structuredClone(x);assert.throws(()=>Plan.plan(x));assert.deepEqual(x,before);}
});
test('copias de browser y servidor son idénticas',()=>{
 for(const name of ['purchase-exterior-close-plan.v1.js','purchase-exterior-close-money.v1.js'])
  assert.ok(fs.readFileSync(require.resolve('../js/core/'+name)).equals(fs.readFileSync(require.resolve('../cotizador/commercial-models/'+name))));
});

test('compra conjunta comparte SKU y suma cada recepción una vez sin reservar stock existente',()=>{
 const x=setup(1,{withStock:false}),parent=x.list,one=x.simulator.rows[0];
 const first={...structuredClone(parent),fbKey:'childA',compraConjuntaId:'list'},second={...structuredClone(parent),fbKey:'childB',compraConjuntaId:'list',ventaFbKey:'saleB'};
 x.children={childA:first,childB:second};x.sales.saleB={...structuredClone(x.sales.sale),id:'V2'};
 parent.origen='conjunta';delete parent.ventaFbKey;parent.sources=[{listId:'childA',ventaFbKey:'sale'},{listId:'childB',ventaFbKey:'saleB'}];
 x.simulator.rows=[{...one,sourceListId:'childA',sourceLine:'childA:0'},{...one,sourceListId:'childB',sourceLine:'childB:0'}];
 x.draft.simulator=x.simulator;
 x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(key=>[key,null]));
 const result=Plan.plan(x),after=result.records.find(r=>r.path==='sisventas/inventario_operativo/P0').after;
 assert.deepEqual([after.general,after.enCompra,after.stockFlowRevision],[6,3,2]);
 assert.equal(Object.hasOwn(after,'asignaciones'),false);assert.equal(Object.hasOwn(after,'reservado'),false);
 assert.deepEqual(result.records.filter(r=>r.path.startsWith('sisventas/ordenes/')).map(r=>r.after.ventaFbKey),['sale','saleB']);
 x.inventory.P0.general=1;
 const lower=Plan.plan(x).records.find(r=>r.path==='sisventas/inventario_operativo/P0').after;
 assert.deepEqual([lower.general,lower.enCompra,lower.stockFlowRevision],[5,3,2]);
});
test('cada hoja mutada tiene inversa escalar que reconstruye el RAW',()=>{
 const x=setup(),copy=structuredClone(x.simulator);copy.parameters.remoteOther='1.00';delete copy.parameters.extraLogisticsUSD;
 x.simulator=copy;
 const result=Plan.plan(x);
 const rtdb=value=>{
  if(value===null||typeof value!=='object')return value??null;
  const entries=Object.entries(value).map(([k,v])=>[k,rtdb(v)]).filter(([,v])=>v!==null);
  return entries.length?Object.fromEntries(entries):null;
 };
 const restore=(value,key,before)=>{
  const [head,...tail]=key.split('/');
  const out=value??{};
  if(tail.length){const next=restore(out[head],tail.join('/'),before);if(next===null)delete out[head];else out[head]=next;}
  else if(before===null)delete out[head];
  else out[head]=before;
  return Object.keys(out).length?out:null;
 };
 const seen=new Set();
 for(const r of result.records){
  let old=rtdb(r.after);
  for(const leaf of result.inverseDelta[r.path]){
   const p=leaf.path?r.path+'/'+leaf.path:r.path;
   assert.ok(!seen.has(p)&&Object.hasOwn(result.patch,p));seen.add(p);
   if(leaf.present)assert.notEqual(typeof leaf.oldValue,'object');
   old=leaf.path?restore(old,leaf.path,leaf.present?leaf.oldValue:null):null;
  }
  assert.deepEqual(rtdb(old),rtdb(r.before));
 }
 assert.equal(seen.size,Object.keys(result.patch).length);
});

test('venta con compra anterior o inventario legado necesita revisión sin borrar sus campos',()=>{
 const prior=[
  x=>x.sales.sale.ordenesCompraIds=['old'],x=>x.sales.sale.recepcionesAplicadas={legacy:10},
  x=>x.sales.sale.compraEstado='ordenada',x=>x.sales.sale.aplicacionExteriorId='legacy',
  x=>x.sales.sale.conciliacionCompraActualizadaEn=10,x=>x.sales.sale.items[0].cantidad=4,
  x=>x.sales.sale.items[0].cant='no numérico',x=>x.sales.sale.subtotal=Infinity,
  x=>x.inventory.P0.reservado=0,x=>x.inventory.P0.consumido=0,x=>x.inventory.P0.rendicionesOT={},
  x=>x.inventory.P0.asignaciones={sale:{reservado:0,consumido:0,liberado:0}},
  x=>x.inventory.P0.asignaciones={sale:{reservado:1,consumido:0,liberado:0}},
  x=>x.inventory.P0.asignaciones={sale:{reservado:0,consumido:1,liberado:0}},
  x=>x.inventory.P0.asignaciones={sale:{reservado:0,consumido:0,liberado:1}},
  x=>x.inventory.P0.asignaciones={sale:{reservado:'NaN'}}
 ];
 for(const mutate of prior){
  const x=setup();mutate(x);
  const untouched=structuredClone(x);
  assert.throws(()=>Plan.plan(x));
  assert.deepEqual(x,untouched);
 }
 const valid=setup();Object.assign(valid.sales.sale.items[0],{cantidad:'3',cant:3});
 valid.sales.sale.compraEstado='preparacion';
 const result=Plan.plan(valid),inv=result.records.find(r=>r.path==='sisventas/inventario_operativo/P0').after;
 assert.deepEqual([inv.general,inv.enCompra,inv.stockFlowRevision],[4,3,2]);
 assert.equal(Object.hasOwn(inv,'asignaciones'),false);
});

test('borrador separado exige la revisión independiente y no se inyecta al original Graph',()=>{
 const input=setup(),before=structuredClone(input.list);
 const fromDraft={...input,simulator:undefined};
 assert.deepEqual(Plan.orderKeysFor(fromDraft),Object.keys(input.orders));
 const result=Plan.plan(fromDraft);
 assert.deepEqual(result.records.find(record=>record.path==='sisventas/listas_materiales/list').before,before);
 assert.deepEqual(result.draftAfter.simulator,input.draft.simulator);
 assert.throws(()=>Plan.plan({...input,draft:undefined}));
 assert.throws(()=>Plan.plan({...input,list:{...input.list,exteriorDirectDraft:input.draft}}));
 assert.throws(()=>Plan.plan({...input,draft:{...input.draft,status:'discarded'}}));
 assert.equal(input.draft.status,'draft');
});

test('se conserva el proveedor del borrador y un cambio de etiqueta se rechaza antes de cerrar',()=>{
 const input=setup();
 const result=Plan.plan(input);
 const sale=result.records.find(record=>record.path==='sisventas/ventas/sale').after;
 assert.equal(sale.items[0].proveedorCompraReal,input.simulator.rows[0].provider);
 for(const {after} of result.records.filter(record=>record.path.startsWith('sisventas/ordenes/'))){
  assert.equal(after.proveedor,'Proveedor');
  assert.equal(after.items[0].proveedorFinal,'Proveedor');
  assert.equal(after.recepciones[0].items[0].proveedor,'Proveedor');
 }
 for(const incompatible of [
  x=>x.providers.provider.nombre='Proveedor renombrado',
  x=>delete x.simulator.rows[0].provider,
  x=>x.providers.provider.activo=false
 ]){
  const copy=setup();
  incompatible(copy);
  const before=structuredClone(copy);
  assert.throws(()=>Plan.plan(copy),{code:'SV_EXTERIOR_CLOSE_PROVIDER'});
  assert.deepEqual(copy,before);
 }
});

test('el conteo previo sin leer stock ni ventas detecta una compra conjunta superior al máximo',()=>{
 const input=setup(61);
 const {listKey,list,draft,simulator}=input;
 list.origen='conjunta';
 delete list.ventaFbKey;
 list.sources=[{listId:'childA',ventaFbKey:'sale'},{listId:'childB',ventaFbKey:'saleB'}];
 simulator.rows=simulator.rows.flatMap(row=>[
  {...row,sourceListId:'childA'}, {...row,sourceListId:'childB'}
 ]);
 const preview=Plan.countBusinessRecords({listKey,list,draft});
 assert.deepEqual(preview,{lists:3,sales:2,inventory:62,orders:3,records:70,maxRecords:64,overLimit:true});
 const {sales,inventory,orders,...withoutBusinessReads}=input;
 assert.throws(()=>Plan.plan(withoutBusinessReads),{code:'SV_EXTERIOR_CLOSE_LIMIT',recordCount:70,maxRecords:64});
 const exact=setup(61,{withStock:false});
 assert.equal(Plan.countBusinessRecords(exact).overLimit,false);
 assert.equal(Plan.countBusinessRecords(exact).records,64);
});

test('lote declarado en centavos se aplica sólo a lo recibido y preserva costo del stock',()=>{
 const x=setup(1,{withStock:false});
 const row=x.simulator.rows[0],item=x.sales.sale.items[0];
 Object.assign(row,{needed:10,existing:8,qty:2,method:'local',agreed:300});
 x.list.items[0].cantidadNecesaria=10;
 x.inventory.P0.general=8;
 Object.assign(item,{qty:10,costoUnitarioPresupuestado:100});
 x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(key=>[key,null]));
 const result=Plan.plan(x);
 const line=result.certificate.lines[0];
 const next=result.records.find(record=>record.path==='sisventas/ventas/sale').after.items[0];
 assert.equal(line.lotCents,60000);
 assert.equal(next.costoTotalCompra,1400);
 assert.equal(next.costoUnitarioPresupuestado,100);
 assert.equal(next.costoRealCompraAcumulado,600);
 for(const variant of [
  {unit:0,version:undefined,pending:false,reject:true},
  {unit:0,version:1,pending:true,reject:true},
  {unit:0,version:1,pending:false,reject:false},
  {unit:0,version:undefined,pending:false,origin:'correccion_manual_autorizada',reject:false}
 ]){
  const current=structuredClone(x),original=current.sales.sale.items[0];
  original.costoUnitarioPresupuestado=variant.unit;
  original.costoUnitarioCompra=variant.unit;
  original.costoVersion=variant.version;
  original.costoOrigen=variant.origin;
  original.comisionCostoHistoricoPendiente=variant.pending;
  if(variant.reject)assert.throws(()=>Plan.plan(current),{code:'SV_EXTERIOR_CLOSE_HISTORIC_COST'});
  else assert.equal(Plan.plan(current).records.find(record=>record.path==='sisventas/ventas/sale').after.items[0].costoTotalCompra,600);
 }
});

test('el certificado de stock prueba el redondeo de medio centavo y distingue lote nuevo',()=>{
 const x=setup(1,{withStock:false});
 const row=x.simulator.rows[0],item=x.sales.sale.items[0];
 Object.assign(row,{needed:3,existing:'1.25',qty:1.75,method:'local',agreed:300});
 item.costoUnitarioPresupuestado='10.004';
 const result=Plan.plan(x),[line]=result.certificate.lines;
 assert.deepEqual(line.existingDecimal,{n:125,d:100});
 assert.deepEqual(line.originalUnitDecimal,{n:10004,d:1000});
 assert.equal(line.stockCostCents,1251);
 assert.equal(line.lotCents,52500);
 const output=result.records.find(record=>record.path==='sisventas/ventas/sale').after.items[0];
 assert.equal(output.costoTotalCompra,537.51);
 assert.equal(output.costoUnitarioPresupuestado,'10.004');
});

test('el costo histórico fuera del límite verificable pide revisión antes de armar la escritura',()=>{
 const x=setup(1,{withStock:false}),row=x.simulator.rows[0];
 Object.assign(row,{needed:3002.123456,existing:'3000.123456',qty:2});
 x.inventory.P0.general=3001;
 x.sales.sale.items[0].qty=row.needed;
 x.list.items[0].cantidadNecesaria=row.needed;
 x.sales.sale.items[0].costoUnitarioPresupuestado='3000.123456';
 const before=structuredClone(x);
 assert.throws(()=>Plan.plan(x),{code:'SV_EXTERIOR_CLOSE_STOCK_PRECISION'});
 assert.deepEqual(x,before);
});

test('orden recibida conserva URL histórica o toma una oferta capturada única del proveedor elegido',()=>{
 const x=setup();
 const material=x.list.items[0],rows=x.simulator.rows,legacy='  referencia anterior sin URL  ';
 Object.assign(material,{proveedorKey:'provider',proveedorUrl:legacy,proveedores:[
  {proveedorKey:'provider',url:'https://old.example/reemplazo-indebido'},
  {proveedorKey:'nuevo',url:'  https://oferta.example/item?q=1  '}
 ]});
 const getOrders=input=>Plan.plan(input).records.filter(record=>record.path.startsWith('sisventas/ordenes/')).map(record=>record.after);
 const [initial,extra]=getOrders(x);
 assert.equal(initial.items[0].proveedorUrl,legacy);
 assert.equal(Object.hasOwn(extra.items[0],'proveedorUrl'),false);
 assert.equal(x.list.items[0].proveedorUrl,legacy);

 x.providers.nuevo={nombre:'Proveedor nuevo',activo:true,url:'https://catalogo.example/ignorar'};
 Object.assign(rows[0],{providerKey:'nuevo',provider:'Proveedor nuevo'});
 assert.equal(getOrders(x)[0].items[0].proveedorUrl,'https://oferta.example/item?q=1');
 assert.equal(x.list.items[0].proveedorUrl,legacy);
 material.proveedores.push({proveedorKey:'nuevo',url:'https://otra.example/item'});
 assert.equal(Object.hasOwn(getOrders(x)[0].items[0],'proveedorUrl'),false);
 material.proveedores.splice(1,2,{proveedorKey:'nuevo',url:'https://usuario:clave@oferta.example/item'});
 assert.equal(Object.hasOwn(getOrders(x)[0].items[0],'proveedorUrl'),false);
 material.proveedorKey='nuevo';
 material.proveedorUrl={url:'https://oferta.example/item'};
 assert.throws(()=>getOrders(x),{code:'SV_EXTERIOR_CLOSE_PROVIDER'});
});

test('cierre prueba exclusión omitida sólo desde la lista original y preserva la línea de venta',()=>{
 const x=setup(2,{withStock:false});
 const excludedRow=x.simulator.rows.pop(),excludedMaterial=x.list.items[1];
 excludedMaterial.incluir=false;
 x.sales.sale.items[1].nota='Referencia histórica';
 const before=structuredClone(x);
 const output=Plan.plan(x);
 const sale=output.records.find(record=>record.path==='sisventas/ventas/sale').after;
 const line=output.certificate.lines.find(line=>line.lineIndex===1);
 assert.deepEqual(line,{sourceListId:'list',ventaKey:'sale',lineIndex:1,productKey:'P1',excluded:true});
 assert.deepEqual(sale.items[1],before.sales.sale.items[1]);
 assert.ok(!Object.keys(output.patch).some(path=>path.startsWith('sisventas/ventas/sale/items/1/')||path.startsWith('sisventas/inventario_operativo/P1/')));
 assert.equal(Plan.countBusinessRecords(x).inventory,1);
 assert.equal(output.records.find(record=>record.path.startsWith('sisventas/ordenes/')).after.items.length,1);
 assert.deepEqual(x,before);

 const explicit=structuredClone(x);
 explicit.simulator.rows.push({...excludedRow,purchaseExcluded:true,existing:0,qty:0});
 assert.equal(Plan.plan(explicit).certificate.lines.find(line=>line.lineIndex===1).index,1);
 explicit.simulator.rows[1].existing=1;
 assert.throws(()=>Plan.plan(explicit));
 explicit.simulator.rows[1]={...excludedRow};
 assert.throws(()=>Plan.plan(explicit));

 for(const marker of [true,undefined]){
  const missing=structuredClone(x);
  if(marker===undefined)delete missing.list.items[1].incluir;
  else missing.list.items[1].incluir=marker;
  const original=structuredClone(missing);
  assert.throws(()=>Plan.plan(missing));
  assert.deepEqual(missing,original);
 }
});

test('cierre vuelve a validar órdenes anteriores y separación en lista raíz y fuentes conjuntas',()=>{
 const x=setup(1,{withStock:false});
 x.list.ordenesIds=[];
 assert.equal(Plan.plan(x).receipt.committed,true);

 const joint=setup(1,{withStock:false}),parent=joint.list,one=joint.simulator.rows[0];
 const child={...structuredClone(parent),fbKey:'child',compraConjuntaId:'list'};
 joint.children={child};
 Object.assign(parent,{origen:'conjunta',sources:[{listId:'child',ventaFbKey:'sale'}]});
 delete parent.ventaFbKey;
 joint.simulator.rows=[{...one,sourceListId:'child',sourceLine:'child:0'}];
 joint.orders=Object.fromEntries(Plan.orderKeysFor(joint).map(id=>[id,null]));
 assert.equal(Plan.plan(joint).receipt.committed,true);

 for(const [input,path] of [[x,['list']],[joint,['list']],[joint,['children','child']]]){
  for(const bad of [
   {ordenesIds:['old']},{ordenesIds:{old:'O'}},{ordenesIds:{}},{ordenesIds:''},{ordenesIds:false},
   {splitManifest:{}},{splitManifest:false},{splitManifest:{id:'split'}}
  ]){
   const invalid=structuredClone(input);
   Object.assign(path.reduce((record,key)=>record[key],invalid),bad);
   const before=structuredClone(invalid);
   assert.throws(()=>Plan.plan(invalid),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
   assert.deepEqual(invalid,before);
  }
 }
});

test('certificados de cantidades atan el stock existente y recibido a los microunits exactos de origen',()=>{
 const x=setup(1,{withStock:false}),row=x.simulator.rows[0],item=x.sales.sale.items[0];
 Object.assign(row,{needed:'0.300000',existing:'0.10',qty:'0.20'});
 Object.assign(item,{qty:0.3,cantidad:'0.3000'});
 x.list.items[0].cantidadNecesaria='0.30';
 const result=Plan.plan(x),[line]=result.certificate.lines;
 assert.deepEqual(line.existingDecimal,{n:1,d:10});
 assert.deepEqual(line.receivedDecimal,{n:2,d:10});
 assert.deepEqual(line.neededDecimal,{n:3,d:10});
 const balance=result.records.find(r=>r.path==='sisventas/inventario_operativo/P0').after;
 assert.deepEqual([balance.general,balance.enCompra,balance.stockFlowRevision],[2.2,3,2]);
 assert.equal(Object.hasOwn(balance,'reservado'),false);
 for(const mutate of [
  invalid=>invalid.simulator.rows[0].existing='00.10',
  invalid=>invalid.simulator.rows[0].qty='2e-1',
  invalid=>invalid.simulator.rows[0].qty='0.2\n',
  invalid=>invalid.simulator.rows[0].qty='0.2000001',
  invalid=>invalid.list.items[0].cantidadNecesaria='3e-1',
  invalid=>invalid.sales.sale.items[0].cantidad='00.3'
 ]){
  const invalid=structuredClone(x);
  mutate(invalid);
  const before=structuredClone(invalid);
  assert.throws(()=>Plan.plan(invalid));
  assert.deepEqual(invalid,before);
 }
 row.existing='0.30';
 row.qty='0.0';
 row.method='stock';
 x.orders={};
 const stockOnly=Plan.plan(x),[stock]=stockOnly.certificate.lines;
 assert.equal(stockOnly.records.some(r=>r.path.startsWith('sisventas/inventario_operativo/')),false);
 assert.deepEqual(stock.existingDecimal,{n:3,d:10});
 assert.deepEqual(stock.receivedDecimal,{n:0,d:1});
 assert.deepEqual(stock.neededDecimal,{n:3,d:10});
 assert.equal(Object.hasOwn(stock,'lotCents'),false);
 const extra=Plan.plan(setup()).certificate.lines.find(line=>Object.hasOwn(line,'extraIndex'));
 assert.deepEqual(extra.receivedDecimal,{n:2,d:1});
 assert.equal(Object.hasOwn(extra,'neededDecimal'),false);
});

test('compra para stock sólo cierra extras si la lista original no tiene materiales de venta',()=>{
 const x=setup();
 const {list,simulator}=x;
 list.origen='stock_paraguay';
 delete list.ventaFbKey;
 simulator.rows=[];
 simulator.parameters.remoteTotalARS='0';
 simulator.parameters.extraLogisticsUSD='0';
 for(const items of [undefined,null,[]]){
  if(items===undefined)delete list.items;else list.items=items;
  x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(id=>[id,null]));
  const result=Plan.plan(x);
  assert.equal(result.receipt.committed,true);
  assert.deepEqual(result.records.map(record=>record.path.split('/')[1]).sort(),['inventario_operativo','listas_materiales','ordenes']);
  assert.equal(result.records.find(record=>record.path==='sisventas/inventario_operativo/PX').after.general,2);
 }
 for(const bad of [{items:[{productoKey:'revisar'}]},{items:{0:{productoKey:'revisar'}}},{items:{}},{items:[],ventaFbKey:'sale'}]){
  const invalid=structuredClone(x);
  Object.assign(invalid.list,bad);
  const before=structuredClone(invalid);
  assert.throws(()=>Plan.countBusinessRecords(invalid),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
  assert.throws(()=>Plan.plan(invalid),{code:'SV_EXTERIOR_CLOSE_REVIEW'});
  assert.deepEqual(invalid,before);
 }
});
for(const [qty,applied,total,surplus] of [[1,1,1200,0],[4,2,1400,2],[1.25,1.25,1250,0]]){
 test('cantidad libre con venta de diez y ocho existentes: '+qty,()=>{
  const x=setup(1,{withStock:false});
  Object.assign(x.simulator.rows[0],{needed:10,existing:8,qty,method:'local',agreed:300});
  x.list.items[0].cantidadNecesaria=10;
  x.inventory.P0.general=8;
  Object.assign(x.sales.sale.items[0],{qty:10,costoUnitarioPresupuestado:100});
  x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(key=>[key,null]));
  const before=structuredClone(x),result=Plan.plan(x),line=result.certificate.lines[0];
  const after=path=>result.records.find(r=>r.path==='sisventas/'+path).after;
  const stock=after('inventario_operativo/P0'),sale=after('ventas/sale'),item=sale.items[0];
  assert.deepEqual(x,before);
  assert.deepEqual([stock.general,stock.enCompra,stock.stockFlowRevision],[8+qty,3,2]);
  assert.deepEqual([item.qty,item.cantidadCompraReal,item.costoTotalCompra,item.costoUnitarioCompra],[10,applied,total,total/10]);
  assert.deepEqual([line.received,line.historicalQty,line.surplusQty,line.saleCents+line.surplusCents],[qty,10-applied,surplus,qty*30000]);
  assert.deepEqual(sale.pagos,x.sales.sale.pagos);
  assert.deepEqual(sale.comisionados,x.sales.sale.comisionados);
  assert.equal(sale.total,x.sales.sale.total);
  const id=Object.keys(x.orders)[0];
  assert.equal(after('ordenes/'+id).items[0].cantidadRecibida,qty);
  if(surplus)assert.deepEqual([stock.costoReferenciaStock.order,stock.costoReferenciaStock.unit],[id,300]);
  assert.throws(()=>Plan.plan({...x,orders:{[id]:after('ordenes/'+id)}}));
 });
}
test('el centavo indivisible queda repartido una sola vez entre venta y excedente',()=>{
 const x=setup(1,{withStock:false});
 Object.assign(x.simulator.rows[0],{qty:4,agreed:'0.2525',method:'local'});
 x.orders=Object.fromEntries(Plan.orderKeysFor(x).map(key=>[key,null]));
 const line=Plan.plan(x).certificate.lines[0];
 assert.deepEqual([line.lotCents,line.saleCents,line.surplusCents],[101,51,50]);
});
