'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Module=require('../cotizador/purchase-receipt-annul-intent-v4'),F=require('../cotizador/sale-financial-dependencies-model');

const Identity=require('../cotizador/purchase-receipt-identity-v4');
function seedOrigin(state,orderKey){
 const path='sisventas/ordenes/'+orderKey,order=state[path],event=order.recepciones[0];
 const slot=Identity.path(event.id);
 assert.equal(Object.hasOwn(state,slot),false);
 const prior=structuredClone(order),stock=structuredClone(state[p]);
 prior.estado='borrador';prior.recepciones=[];prior._svReadRevision--;
 delete prior.totalRealRecibido;
 for(const line of event.items){
  const item=prior.items[line.index];
  item.cantidadRecibida-=line.cantidad;delete item.costoRealAcumulado;delete item.costoUnitarioReal;
  stock.general-=line.cantidad;stock.enCompra+=line.cantidad;
 }
 stock.stockFlowRevision--;delete stock.operaciones[event.id];
 const plan={operationId:event.id,preconditions:{[path]:prior,[p]:stock},patch:{[path]:order,[p]:state[p]}};
 state[slot]=structuredClone(Identity.prepare({plan,orderKey,actorUid:event.usuario,stamp:event.ts,previous:null}).value);
}
function confirmOrigins(state,r){
 for(const id of r.records[0].after.anulacionRecepcion.declaration.receiptIds){
  const path=Identity.path(id);
  assert.deepEqual(r.preconditions[path],state[path]);
  assert.deepEqual(r.originUpdates[path],{...state[path],reversedBy:r.records[0].after.anulacionRecepcion.operationId});
 }
 Object.assign(state,structuredClone(r.originUpdates));
}
function fixture(){const order={_svReadRevision:3,estado:'recepcion_parcial',numero:'OC-1',items:[{productoKey:'p1',cantidadOrdenada:3,cantidadRecibida:2,costoRealAcumulado:14,costoUnitarioReal:7}],recepciones:[{id:'receipt1',ts:10,usuario:'u',items:[{index:0,cantidad:2,costoUnitarioReal:7}]}],totalRealRecibido:14};const state={'sv_chat_roles/u':{activo:true,rol:'administrativo'},'sv_permisos/administrativo':{indiceVersion:2,indiceRevision:4,indiceModulos:{ordenes:true},acciones:{ordenes:{anularRecepcion:true}}},'sv_access_resets/u':{version:8},'sisventas/config/stockFlow':{schema:1,ready:true,cutId:'cut1'},'sisventas/ordenes/o1':order,'sisventas/inventario_operativo/p1':{general:8,enCompra:4,stockFlowRevision:7,costoReferenciaStock:{unit:7},operaciones:{receipt1:10}}};const declaration={kind:'incorrect-entry',reason:'Cantidad ingresada por error',receiptIds:['receipt1'],quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'};const input={orderKey:'o1',operationId:'annul1',expectedHash:F.sourceDigest(order),declaration};seedOrigin(state,'o1');const reads=[];return{state,reads,input,ports:{readFresh:async p=>{reads.push(p);return structuredClone(state[p]??null);},authenticatedActor:async()=>({uid:'u',claims:{uid:'u',svAccessVersion:8}}),now:()=>20}};}
test('declaración responsable autorizada compone cálculo real y preserva economía',async()=>{const f=fixture(),before=structuredClone(f.state),r=await Module.create(f.ports).prepare(f.input);assert.equal(r.status,'prepared');assert.deepEqual(f.state,before);assert.equal(r.committed,undefined);assert.equal(r.records.length,2);const order=r.records[0].after;assert.deepEqual(order.items,before['sisventas/ordenes/o1'].items);assert.deepEqual(order.recepciones,before['sisventas/ordenes/o1'].recepciones);assert.deepEqual(order.anulacionRecepcion.declaration,f.input.declaration);assert.equal(order.anulacionRecepcion.evidenceOrigin,'authorized-responsible-declaration');assert.equal(r.records[1].after.general,6);assert.equal(r.records[1].after.enCompra,3);assert.equal(r.records[1].after.stockFlowRevision,8);assert.deepEqual(r.records[1].after.costoReferenciaStock,{unit:7});assert.ok(!r.records.some(x=>x.path.includes('/ventas/')));});
test('pérdida de ACK y recarga: misma intención no produce segundo descuento',async()=>{const f=fixture(),a=Module.create(f.ports),r=await a.prepare(f.input);let commits=0;
 // Atomic local fixture only: not Firebase/CAS authority evidence.
 function apply(records,conditions){for(const[p,value]of Object.entries(conditions))assert.deepEqual(f.state[p]??null,value);for(const row of records)assert.deepEqual(f.state[row.path],row.before);for(const row of records)f.state[row.path]=structuredClone(row.after);commits++;}
 apply(r.records,r.preconditions);confirmOrigins(f.state,r);const replay=await Module.create(f.ports).prepare(f.input);assert.equal(replay.status,'replay');assert.deepEqual(replay.records,[]);assert.equal(commits,1);assert.equal(f.state['sisventas/inventario_operativo/p1'].general,6);assert.equal(f.state['sisventas/inventario_operativo/p1'].stockFlowRevision,8);
 await assert.rejects(a.prepare({...f.input,operationId:'annul2'}),{code:'SV_PURCHASE_ANNUL_REVIEW'});
 await assert.rejects(a.prepare({...f.input,declaration:{...f.input.declaration,reason:'Otra declaración distinta'}}),{code:'SV_PURCHASE_ANNUL_REVIEW'});});
for(const [name,mutate]of Object.entries({quantity:f=>f.input.declaration.quantities[0].quantity=1,receipt:f=>f.input.declaration.receiptIds=['other'],missingReason:f=>f.input.declaration.reason='',priorOutput:f=>f.input.declaration.priorEffect='already-reversed',custody:f=>f.input.declaration.custody='affected',unknownFields:f=>f.input.declaration.verified=true,legacy:f=>f.state['sisventas/inventario_operativo/p1'].reservado=0,receiptEffect:f=>delete f.state['sisventas/inventario_operativo/p1'].operaciones.receipt1,hash:f=>f.input.expectedHash='0'.repeat(64)}))test('revisión sin escribir: '+name,async()=>{const f=fixture();mutate(f);const before=structuredClone(f.state);await assert.rejects(Module.create(f.ports).prepare(f.input));assert.deepEqual(f.state,before);});
test('acción denegada no admite declaración ni lectura de negocio',async()=>{const f=fixture();f.state['sv_permisos/administrativo'].acciones.ordenes.anularRecepcion=false;await assert.rejects(Module.create(f.ports).prepare(f.input),{code:'SV_PURCHASE_AUTH_CHANGED'});assert.ok(!f.reads.some(p=>p.startsWith('sisventas/')));});
test('devolución física al proveedor registrada con sentido distinto de retorno OT',async()=>{const f=fixture();f.input.declaration.kind='supplier-return';f.input.declaration.reason='Salida física hacia proveedor confirmada';const r=await Module.create(f.ports).prepare(f.input);assert.equal(r.records[0].after.anulacionRecepcion.kind,'supplier-return');assert.equal(r.records[1].after.general,6);});
test('cambio concurrente conserva precondición original y no se confunde con CAS',async()=>{const f=fixture(),r=await Module.create(f.ports).prepare(f.input);f.state['sisventas/inventario_operativo/p1'].general=7;assert.notDeepEqual(f.state['sisventas/inventario_operativo/p1'],r.preconditions['sisventas/inventario_operativo/p1']);assert.ok(r.requires.includes('conditional-commit'));});

const a='sisventas/ordenes/o1',b='sisventas/ordenes/o2',p='sisventas/inventario_operativo/p1';
function pair(duplicate=false){
 const f=fixture(),s=f.state;
 s[b]=structuredClone(s[a]);s[b].numero='OC-2';
 if(!duplicate){
  Object.assign(s[b].recepciones[0],{id:'receipt2',ts:11});
  s[p].operaciones.receipt2=11;seedOrigin(s,'o2');
 }
 const second=structuredClone(f.input);
 Object.assign(second,{orderKey:'o2',operationId:'annul2',expectedHash:F.sourceDigest(s[b])});
 second.declaration.receiptIds=[s[b].recepciones[0].id];
 return {s,prepare:Module.create(f.ports).prepare,first:f.input,second};
}
function apply(s,r){
 for(const [k,v] of Object.entries(r.preconditions))assert.deepEqual(s[k]??null,v);
 confirmOrigins(s,r);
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
 await replayWithoutChanges({s,prepare},own);await replayWithoutChanges({s,prepare},other);
});
test('Declarar el identificador de la otra OC no permite preparar la anulación',async()=>{
 const {s,prepare,first}=pair(),before=structuredClone(s);
 first.declaration.receiptIds=['receipt2'];
 await assert.rejects(prepare(first));assert.deepEqual(s,before);
});
test('Dos OC con la misma marca histórica no deben permitir descontar dos veces',async()=>{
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

async function deniedWithoutChanges(x,request){
 const before=structuredClone(x.s);
 await assert.rejects(x.prepare(request),{code:'SV_PURCHASE_ANNUL_REVIEW'});
 assert.deepEqual(x.s,before);
}
async function replayWithoutChanges(x,request){
 const before=structuredClone(x.s),r=await x.prepare(request);
 assert.equal(r.status,'replay');assert.deepEqual(r.records,[]);
 assert.deepEqual(r.originUpdates??{},{});assert.deepEqual(x.s,before);
}
for(const reverse of [true,false])test('Sin origen histórico, ambas órdenes ambiguas quedan intactas '+reverse,async()=>{
 const x=pair(true);delete x.s[Identity.path('receipt1')];
 for(const r of reverse?[x.second,x.first]:[x.first,x.second])await deniedWithoutChanges(x,r);
});
for(const reverse of [true,false])test('Marca copiada con origen acreditado, sólo el titular revierte '+reverse,async()=>{
 const x=pair(true),owner=reverse?x.second:x.first,copy=reverse?x.first:x.second;
 if(reverse){delete x.s[Identity.path('receipt1')];seedOrigin(x.s,'o2');}
 await deniedWithoutChanges(x,copy);apply(x.s,await x.prepare(owner));
 await deniedWithoutChanges(x,copy);await replayWithoutChanges(x,owner);
 assert.deepEqual([x.s[p].general,x.s[p].enCompra,x.s[p].stockFlowRevision],[6,3,8]);
});
test('Dos intentos simultáneos, el segundo queda obsoleto y el primero se verifica sin mutar',async()=>{
 const x=pair(),other={...x.first,operationId:'competing'};
 const [first,second]=await Promise.all([x.prepare(x.first),x.prepare(other)]);
 apply(x.s,first);const snapshot=structuredClone(x.s);
 assert.throws(()=>apply(x.s,second),{code:'ERR_ASSERTION'});assert.deepEqual(x.s,snapshot);
 await deniedWithoutChanges(x,other);await replayWithoutChanges(x,x.first);
});
test('Sólo cambia el origen entre preparación y commit, o antes de confirmar un replay',async()=>{
 const x=pair(),r=await x.prepare(x.first),slot=Identity.path('receipt1');
 x.s[slot].reversedBy='competing';const snapshot=structuredClone(x.s);
 assert.throws(()=>apply(x.s,r),{code:'ERR_ASSERTION'});assert.deepEqual(x.s,snapshot);
 await deniedWithoutChanges(x,x.first);
 const y=pair();apply(y.s,await y.prepare(y.first));y.s[slot].reversedBy='competing';
 await deniedWithoutChanges(y,y.first);
});

test('venta vinculada ausente exige revisión, nunca anula sólo stock',async()=>{
 const f=fixture(),order=f.state['sisventas/ordenes/o1'];
 order.ventaFbKey='v1';f.input.expectedHash=F.sourceDigest(order);
 const before=structuredClone(f.state);
 await assert.rejects(Module.create(f.ports).prepare(f.input),{code:'SV_PURCHASE_ANNUL_REVIEW',statusCode:409});
 assert.ok(f.reads.includes('sisventas/ventas/v1'));assert.deepEqual(f.state,before);
});

for(const [field,value] of Object.entries({schema:2,sourceKey:'another',kind:'supplier-return',receiptIds:['foreign']}))test('replay rechaza comprobante contradictorio '+field,async()=>{
 const f=fixture(),prepare=Module.create(f.ports).prepare,r=await prepare(f.input);
 for(const row of r.records)f.state[row.path]=structuredClone(row.after);
 confirmOrigins(f.state,r);
 const terminal=f.state['sisventas/ordenes/'+f.input.orderKey].anulacionRecepcion;
 terminal[field]=value;
 const before=structuredClone(f.state);
 await assert.rejects(prepare(f.input),{code:'SV_PURCHASE_ANNUL_REVIEW'});
 assert.deepEqual(f.state,before);
});
