'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Model=require('../cotizador/ot-material-correction-stock-model');
const Physical=require('../cotizador/ot-physical-confirmation-model');
const State=require('../cotizador/ot-material-state');
const actor={uid:'admin',name:'Administrador ficticio',role:'admin',allowed:true};
const inv=(general=0)=>({general,reservado:0,consumido:0,asignaciones:{},custom:{untouched:true}});
function installed({general=0,quantity=1,legacy=false}={}){
 const before={cod:'P-OLD',productoKey:'old',vendida:quantity,qty:quantity,cantidad:quantity,entregada:quantity,instalada:quantity,custodiaActiva:true,custodiaClasificada:true,adicionalOT:true,destinoVenta:'original',ventaDestinoFbKey:'sale',agregadoEn:'2026-12-02'};
 let inventory,receipt,revision;
 if(legacy){receipt=State.legacyReceiptIdentity({otKey:'ot',rowKey:'0',productKey:'old',row:before});revision=1;inventory={...inv(general),consumido:quantity,asignaciones:{sale:{reservado:0,consumido:quantity,liberado:0}},rendicionesOT:{[receipt]:{revision:1,instalada:quantity,deReserva:0,deGeneral:quantity,enReserva:0,ot:'ot',venta:'sale'}}};}
 else {const result=Physical.confirm({kind:'installation',inventory:inv(general),productKey:'old',otKey:'ot',rowKey:'0',allocation:'sale',operationId:'install-original',at:100,beforeDelivered:quantity,targetDelivered:quantity,beforeInstalled:0,targetInstalled:quantity,returned:0,heldByOthers:0,actor});inventory=result.inventory;receipt=result.receipt;revision=result.revision;}
 Object.assign(before,{stockRegistro:receipt,stockRevision:revision,stockPendiente:false});
 return {inventory,before};
}
function command(fixture,extra={}){const result={inventories:{old:fixture.inventory,new:inv(5)},oldProductKey:'old',newProductKey:'new',otKey:'ot',saleKey:'sale',rowKey:'0',beforeRow:fixture.before,targetQty:2,actor,operationId:'correct-first',at:200,...extra};result.heldByOthers=extra.heldByOthers??Object.fromEntries([...new Set([result.oldProductKey,result.newProductKey])].map(id=>[id,0]));return result;}

test('installed SKU replacement restores only real old stock, consumes corrected product, preserves sources',()=>{
 const f=installed({general:3}),input=command(f),before=structuredClone(input),result=Model.plan(input);
 assert.equal(result.inventoryChanges.old.general,3);assert.equal(result.inventoryChanges.old.consumido,0);assert.equal(result.inventoryChanges.new.general,3);assert.equal(result.inventoryChanges.new.consumido,2);
 assert.equal(result.rowStock.entregada,2);assert.equal(result.rowStock.instalada,2);assert.equal(result.rowStock.custodiaClasificada,true);
 assert.deepEqual(result.audit.receiptBeforeSnapshot,f.inventory.rendicionesOT[f.before.stockRegistro]);
 assert.equal(result.inventoryChanges.old.rendicionesOT[f.before.stockRegistro],undefined);assert.deepEqual(input,before);
 assert.deepEqual(result.inventoryChanges.old.confirmacionesOT,f.inventory.confirmacionesOT);
});
test('initial-zero artificial stock never becomes a phantom real unit after replacement',()=>{
 const f=installed(),result=Model.plan(command(f));assert.equal(result.audit.reversedRegularization,1);assert.equal(result.audit.releasedReal,0);assert.equal(result.inventoryChanges.old.general,0);assert.equal(result.inventoryChanges.old.consumido,0);
 assert.deepEqual(result.inventoryChanges.old.regularizacionesOT,f.inventory.regularizacionesOT);
});
test('same SKU quantity decreases and increases exactly without duplicating consumption',()=>{
 for(const targetQty of [0.5,1,2,5]){const f=installed({general:4,quantity:2}),result=Model.plan(command(f,{newProductKey:'old',targetQty}));assert.equal(result.inventoryChanges.old.consumido,targetQty);assert.equal(result.inventoryChanges.old.general,Math.max(0,4-targetQty));assert.equal(result.audit.newRegularization,Math.max(0,targetQty-4));}
});
test('fully delivered custody replacement preserves delivery status without installing',()=>{
 const d=Physical.confirm({kind:'delivery',inventory:inv(2),productKey:'old',otKey:'ot',rowKey:'0',allocation:'sale',operationId:'deliver-original',at:100,beforeDelivered:0,targetDelivered:1,beforeInstalled:0,targetInstalled:0,returned:0,heldByOthers:0,actor});
 const f={inventory:d.inventory,before:{cod:'P-OLD',productoKey:'old',qty:1,vendida:1,cantidad:1,entregada:1,instalada:0,custodiaActiva:true,custodiaClasificada:false,stockRegistro:d.receipt,stockRevision:d.revision}},result=Model.plan(command(f));
 assert.equal(result.inventoryChanges.old.general,2);assert.equal(result.inventoryChanges.old.reservado,0);assert.equal(result.inventoryChanges.new.reservado,2);assert.equal(result.inventoryChanges.new.general,3);assert.equal(result.rowStock.instalada,0);assert.equal(result.rowStock.entregada,2);assert.equal(result.rowStock.custodiaClasificada,false);
});
test('legacy installed receipt without fila and without productKey uses its exact canonical hash',()=>{
 const f=installed({general:1,legacy:true});delete f.before.productoKey;const result=Model.plan(command(f));assert.equal(result.audit.legacy,true);assert.equal(result.audit.reversedRegularization,0);assert.equal(result.inventoryChanges.old.general,2);assert.equal(result.inventoryChanges.old.consumido,0);
 const bad=structuredClone(f);bad.before.agregadoEn='different';assert.throws(()=>Model.plan(command(bad)),/histórico/);
});
test('legacy receipt can have later native confirmations without inventing manufacturing',()=>{
 const f=installed({general:0,legacy:true}),r=Physical.confirm({kind:'installation',inventory:f.inventory,productKey:'old',otKey:'ot',rowKey:'0',allocation:'sale',operationId:'later-install',at:150,beforeDelivered:2,targetDelivered:2,beforeInstalled:1,targetInstalled:2,returned:0,heldByOthers:0,receipt:f.before.stockRegistro,revision:1,actor});
 f.inventory=r.inventory;Object.assign(f.before,{qty:2,vendida:2,cantidad:2,entregada:2,instalada:2,stockRevision:2});const result=Model.plan(command(f));assert.equal(result.audit.legacy,true);assert.equal(result.audit.reversedRegularization,1);assert.equal(result.inventoryChanges.old.general,1);
});
test('foreign allocations, receipts and metadata remain exact',()=>{
 const f=installed({general:3});Object.assign(f.inventory,{reservado:4,consumido:3});f.inventory.asignaciones.other={reservado:4,consumido:2,liberado:7,annotation:'retain'};f.inventory.rendicionesOT['a'.repeat(64)]={revision:1,ot:'other-ot',venta:'other',fila:'4',instalada:2,deReserva:2,deGeneral:0,enReserva:4};
 const foreign=structuredClone(f.inventory),result=Model.plan(command(f));assert.deepEqual(result.inventoryChanges.old.asignaciones.other,foreign.asignaciones.other);assert.deepEqual(result.inventoryChanges.old.rendicionesOT['a'.repeat(64)],foreign.rendicionesOT['a'.repeat(64)]);assert.equal(result.inventoryChanges.old.reservado,4);assert.equal(result.inventoryChanges.old.consumido,2);assert.deepEqual(result.inventoryChanges.old.custom,foreign.custom);
});
test('same attempt replays unchanged and different payload cannot reuse it',()=>{
 const f=installed(),c=command(f),first=Model.plan(c),second=Model.plan({...c,inventories:first.inventoryChanges});assert.equal(second.replayed,true);assert.deepEqual(second.inventoryChanges,first.inventoryChanges);assert.throws(()=>Model.plan({...c,targetQty:3,inventories:first.inventoryChanges}),/intento/);
});
test('a second replacement reverses only the current generation regularization',()=>{
 const f=installed(),first=Model.plan(command(f,{inventories:{old:f.inventory,new:inv(0)}})),newBefore={...f.before,productoKey:'new',qty:2,vendida:2,cantidad:2,...first.rowStock};
 const second=Model.plan({inventories:{...first.inventoryChanges,third:inv(5)},oldProductKey:'new',newProductKey:'third',otKey:'ot',saleKey:'sale',rowKey:'0',beforeRow:newBefore,targetQty:1,actor,operationId:'correct-second',at:300,heldByOthers:{new:0,third:0}});
 assert.equal(second.audit.reversedRegularization,2);assert.equal(second.inventoryChanges.new.general,0);assert.equal(second.inventoryChanges.new.consumido,0);assert.deepEqual(second.inventoryChanges.new.correccionesOT['correct-first'],first.audit);assert.equal(second.inventoryChanges.third.general,4);
});
test('mixed returns, damage or partial classification require explicit reconciliation',()=>{
 for(const patch of [{devuelta:1},{devueltaPendiente:1},{danada:1},{faltante:1},{entregada:0},{instalada:0.5},{stockPendiente:true}]){const f=installed();Object.assign(f.before,patch);assert.throws(()=>Model.plan(command(f)));}
});
test('mismatched receipt, missing revision or missing native audit reject without mutation',()=>{
 for(const mutate of [f=>f.before.stockRevision=9,f=>f.inventory.rendicionesOT[f.before.stockRegistro].fila='1',f=>delete f.inventory.confirmacionesOT,f=>f.inventory.regularizacionesOT['install-original'].r0.regularization=0]){const f=installed();mutate(f);const c=command(f),before=structuredClone(c);assert.throws(()=>Model.plan(c));assert.deepEqual(c,before);}
});
test('only active authorized admin can correct and quantities must be positive finite',()=>{
 for(const actor of [{uid:'u',role:'administrativo',allowed:true},{uid:'u',role:'admin',allowed:false},{uid:'u',role:'admin',allowed:true,viewAs:true},{uid:'u',role:'admin',allowed:true,active:false}])assert.throws(()=>Model.plan(command(installed(),{actor})),/administrador/);
 for(const targetQty of [0,-1,NaN,Infinity,'2'])assert.throws(()=>Model.plan(command(installed(),{targetQty})));
});
test('duplicate active row receipt and orphan manufacturing audit cannot be hidden by a correction',()=>{
 const duplicate=installed({general:3}),entry=duplicate.inventory.rendicionesOT[duplicate.before.stockRegistro];duplicate.inventory.rendicionesOT['b'.repeat(64)]=structuredClone(entry);duplicate.inventory.consumido+=1;duplicate.inventory.asignaciones.sale.consumido+=1;assert.throws(()=>Model.plan(command(duplicate)),/más de un recibo/);
 const legacy=installed({legacy:true});legacy.inventory.regularizacionesOT={orphan:{r0:{receipt:legacy.before.stockRegistro,regularization:1}}};assert.throws(()=>Model.plan(command(legacy)),/sin confirmación/);
});
test('both source and target custody need authoritative coverage before changing the product',()=>{
 for(const heldByOthers of [0,{new:0},{old:0},{old:0,new:0,unknown:0}])assert.throws(()=>Model.plan(command(installed(),{heldByOthers})),/custodia de ambos/);
 assert.throws(()=>Model.plan(command(installed(),{heldByOthers:{old:1,new:0}})),/otras custodias/);
 const f=installed(),c=command(f,{newProductKey:'old',heldByOthers:0});assert.doesNotThrow(()=>Model.plan(c));
});
test('planned reservations of other rows in the same sale stay unchanged for either product',()=>{
 const f=installed({general:4,quantity:2});f.inventory.reservado=3;f.inventory.asignaciones.sale.reservado=3;
 const same=Model.plan(command(f,{newProductKey:'old',targetQty:1}));assert.equal(same.inventoryChanges.old.reservado,3);assert.equal(same.inventoryChanges.old.asignaciones.sale.reservado,3);assert.equal(same.inventoryChanges.old.general,3);assert.equal(same.inventoryChanges.old.consumido,1);
 const target={...inv(5),reservado:4,asignaciones:{sale:{reservado:4,consumido:0,liberado:0}}};
 const different=Model.plan(command(f,{inventories:{old:f.inventory,new:target}}));assert.equal(different.inventoryChanges.old.reservado,3);assert.equal(different.inventoryChanges.new.reservado,4);assert.equal(different.inventoryChanges.new.asignaciones.sale.reservado,4);assert.equal(different.inventoryChanges.new.general,3);assert.equal(different.inventoryChanges.new.consumido,2);
});
test('contradictory source quantities cannot be silently normalized',()=>{for(const patch of [{qty:2},{cantidad:'1'},{cantidadInstalada:0}]){const f=installed();Object.assign(f.before,patch);assert.throws(()=>Model.plan(command(f)),/originales/);}});
