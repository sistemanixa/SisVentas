'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Module=require('../cotizador/purchase-receipt-annul-intent-v4'),F=require('../cotizador/sale-financial-dependencies-model');
function fixture(){const order={_svReadRevision:3,estado:'recepcion_parcial',ventaFbKey:'v1',items:[{productoKey:'p1',cantidadOrdenada:3,cantidadRecibida:2,costoRealAcumulado:14,costoUnitarioReal:7}],recepciones:[{id:'receipt1',ts:10,usuario:'u',items:[{index:0,cantidad:2,costoUnitarioReal:7}]}],totalRealRecibido:14};const state={'sv_chat_roles/u':{activo:true,rol:'administrativo'},'sv_permisos/administrativo':{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{anularRecepcion:true}}},'sv_access_resets/u':{version:8},'sisventas/config/stockFlow':{schema:1,ready:true,cutId:'cut1'},'sisventas/ordenes/o1':order,'sisventas/inventario_operativo/p1':{general:8,enCompra:4,stockFlowRevision:7,costoReferenciaStock:{unit:7},operaciones:{receipt1:10}}};const declaration={kind:'incorrect-entry',reason:'Cantidad ingresada por error',receiptIds:['receipt1'],quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'};const input={orderKey:'o1',operationId:'annul1',expectedHash:F.sourceDigest(order),declaration};const reads=[];return{state,reads,input,ports:{readFresh:async p=>{reads.push(p);return structuredClone(state[p]??null);},authenticatedActor:async()=>({uid:'u',claims:{uid:'u',svAccessVersion:8}}),now:()=>20}};}
test('declaración responsable autorizada compone cálculo real y preserva economía',async()=>{const f=fixture(),before=structuredClone(f.state),r=await Module.create(f.ports).prepare(f.input);assert.equal(r.status,'prepared');assert.deepEqual(f.state,before);assert.equal(r.committed,undefined);assert.equal(r.records.length,2);const order=r.records[0].after;assert.deepEqual(order.items,before['sisventas/ordenes/o1'].items);assert.deepEqual(order.recepciones,before['sisventas/ordenes/o1'].recepciones);assert.deepEqual(order.anulacionRecepcion.declaration,f.input.declaration);assert.equal(order.anulacionRecepcion.evidenceOrigin,'authorized-responsible-declaration');assert.equal(r.records[1].after.general,6);assert.equal(r.records[1].after.enCompra,3);assert.equal(r.records[1].after.stockFlowRevision,8);assert.deepEqual(r.records[1].after.costoReferenciaStock,{unit:7});assert.ok(!r.records.some(x=>x.path.includes('/ventas/')));});
test('pérdida de ACK y recarga: misma intención no produce segundo descuento',async()=>{const f=fixture(),a=Module.create(f.ports),r=await a.prepare(f.input);let commits=0;
 // Atomic local fixture only: not Firebase/CAS authority evidence.
 function apply(records,conditions){for(const[p,value]of Object.entries(conditions))assert.deepEqual(f.state[p]??null,value);for(const row of records)assert.deepEqual(f.state[row.path],row.before);for(const row of records)f.state[row.path]=structuredClone(row.after);commits++;}
 apply(r.records,r.preconditions);const replay=await Module.create(f.ports).prepare(f.input);assert.equal(replay.status,'replay');assert.deepEqual(replay.records,[]);assert.equal(commits,1);assert.equal(f.state['sisventas/inventario_operativo/p1'].general,6);assert.equal(f.state['sisventas/inventario_operativo/p1'].stockFlowRevision,8);
 await assert.rejects(a.prepare({...f.input,operationId:'annul2'}),{code:'SV_PURCHASE_ANNUL_REVIEW'});
 await assert.rejects(a.prepare({...f.input,declaration:{...f.input.declaration,reason:'Otra declaración distinta'}}),{code:'SV_PURCHASE_ANNUL_REVIEW'});});
for(const [name,mutate]of Object.entries({quantity:f=>f.input.declaration.quantities[0].quantity=1,receipt:f=>f.input.declaration.receiptIds=['other'],missingReason:f=>f.input.declaration.reason='',priorOutput:f=>f.input.declaration.priorEffect='already-reversed',custody:f=>f.input.declaration.custody='affected',unknownFields:f=>f.input.declaration.verified=true,legacy:f=>f.state['sisventas/inventario_operativo/p1'].reservado=0,receiptEffect:f=>delete f.state['sisventas/inventario_operativo/p1'].operaciones.receipt1,hash:f=>f.input.expectedHash='0'.repeat(64)}))test('revisión sin escribir: '+name,async()=>{const f=fixture();mutate(f);const before=structuredClone(f.state);await assert.rejects(Module.create(f.ports).prepare(f.input));assert.deepEqual(f.state,before);});
test('acción denegada no admite declaración ni lectura de negocio',async()=>{const f=fixture();f.state['sv_permisos/administrativo'].acciones.ordenes.anularRecepcion=false;await assert.rejects(Module.create(f.ports).prepare(f.input),{code:'SV_PURCHASE_AUTH_CHANGED'});assert.ok(!f.reads.some(p=>p.startsWith('sisventas/')));});
test('devolución física al proveedor registrada con sentido distinto de retorno OT',async()=>{const f=fixture();f.input.declaration.kind='supplier-return';f.input.declaration.reason='Salida física hacia proveedor confirmada';const r=await Module.create(f.ports).prepare(f.input);assert.equal(r.records[0].after.anulacionRecepcion.kind,'supplier-return');assert.equal(r.records[1].after.general,6);});
test('cambio concurrente conserva precondición original y no se confunde con CAS',async()=>{const f=fixture(),r=await Module.create(f.ports).prepare(f.input);f.state['sisventas/inventario_operativo/p1'].general=7;assert.notDeepEqual(f.state['sisventas/inventario_operativo/p1'],r.preconditions['sisventas/inventario_operativo/p1']);assert.ok(r.requires.includes('conditional-commit'));});

const a='sisventas/ordenes/o1',b='sisventas/ordenes/o2',p='sisventas/inventario_operativo/p1';
function pair(duplicate=false){
 const f=fixture(),s=f.state;
 s[b]=structuredClone(s[a]);s[b].ventaFbKey='v2';
 if(!duplicate){
  Object.assign(s[b].recepciones[0],{id:'receipt2',ts:11});
  s[p].operaciones.receipt2=11;
 }
 const second=structuredClone(f.input);
 Object.assign(second,{orderKey:'o2',operationId:'annul2',expectedHash:F.sourceDigest(s[b])});
 second.declaration.receiptIds=[s[b].recepciones[0].id];
 return {s,prepare:Module.create(f.ports).prepare,first:f.input,second};
}
function apply(s,r){
 for(const [k,v] of Object.entries(r.preconditions))assert.deepEqual(s[k]??null,v);
 for(const row of r.records)s[row.path]=structuredClone(row.after);
}
for(const reverse of [false,true])test('Dos OC en un SKU, se preserva la ajena al anular '+(reverse?'o2':'o1'),async()=>{
 const {s,prepare,first,second}=pair();
 const [own,other,foreign]=reverse?[second,first,a]:[first,second,b];
 const original=structuredClone(s[foreign]),stale=await prepare(other);
 apply(s,await prepare(own));
 assert.deepEqual(s[foreign],original);
 assert.deepEqual([s[p].general,s[p].enCompra,s[p].stockFlowRevision],[6,3,8]);
 const snapshot=structuredClone(s);
 assert.throws(()=>apply(s,stale));assert.deepEqual(s,snapshot);
 assert.equal((await prepare(own)).records.length,0);
 apply(s,await prepare(other));
 assert.deepEqual([s[p].general,s[p].enCompra,s[p].stockFlowRevision],[4,2,9]);
});
test('Declarar el identificador de la otra OC no permite preparar la anulación',async()=>{
 const {s,prepare,first}=pair(),before=structuredClone(s);
 first.declaration.receiptIds=['receipt2'];
 await assert.rejects(prepare(first));assert.deepEqual(s,before);
});
if(process.env.SV_OC_IDENTITY_STRICT==='1')test('Dos OC con la misma marca histórica no deben permitir descontar dos veces',async()=>{
 const {s,prepare,first,second}=pair(true);
 apply(s,await prepare(first));
 await assert.rejects(prepare(second));
});
test('La marca de ingreso es por producto e ID, sin prefijo de orden',async()=>{
 const models=require('../js/core/purchase-order-models.v1').create();
 async function receive(orderKey,id,inventory){
  const item={productoKey:id,codigo:id,cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:7};
  return models.plan('receipt',{operationId:'shared_receipt',orderKey,actor:'actor',stamp:150,
   order:{estado:'borrador',items:[item]},inventory,
   lines:[{index:0,quantity:1,unitCost:9,providerKey:'provider',provider:'Proveedor',expectedItem:structuredClone(item)}]});
 }
 const stock={general:5,enCompra:2,stockFlowRevision:1};
 const r=await receive('o1','p1',{p1:stock});
 assert.equal(r.inventory.p1.operaciones.shared_receipt,150);
 await assert.rejects(receive('o2','p1',r.inventory),{code:'SV_PURCHASE_RECEIPT_REVIEW'});
 const other=await receive('o2','p2',{p2:stock});
 assert.equal(other.inventory.p2.operaciones.shared_receipt,150);
});
