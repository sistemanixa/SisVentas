'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {capture}=require('./helpers/v4-oc-plan-measure.fixture.cjs'),{get,set}=require('./helpers/purchase-order-receipt-persistence.fixture.cjs');
const Operational=require('../cotizador/operational-read-model'),Index=require('../cotizador/payment-membership-index'),Graph=require('../cotizador/sale-delete-target-index'),GraphDelta=require('../cotizador/sale-delete-target-index-delta'),Shape=require('../cotizador/purchase-exterior-source-shape'),Models=require('../js/core/purchase-order-models.v1'),F=require('../cotizador/sale-financial-dependencies-model');
test('inventario completo de lecturas y destinos reales de las tres OC',async()=>{for(const [kind,reads,writes,readOnly]of [['standalone',11,6,5],['linked',40,53,17],['annul',11,6,5]]){const {plan}=await capture(kind),r=Object.keys(plan.preconditions),w=Object.keys(plan.patch),overlap=(a,b)=>a===b||a.startsWith(b+'/')||b.startsWith(a+'/');const origins=r.filter(p=>p.startsWith('sv_purchase_receipt_origins/v1/'));
 assert.equal(origins.length,1);
 const slot=origins[0],value=plan.patch[slot];
 assert.equal(slot,'sv_purchase_receipt_origins/v1/'+value.operationId);
 if(kind==='annul')assert.deepEqual(value,{...plan.preconditions[slot],reversedBy:plan.operationId});
 else {assert.equal(plan.preconditions[slot],null);assert.equal(value.operationId,plan.operationId);}
 assert.equal(r.length,reads+1);assert.equal(w.length,writes+1);assert.equal(r.filter(p=>!w.some(t=>overlap(p,t))).length,readOnly);assert.equal(new Set([...r,...w]).size,r.length+w.filter(p=>!r.includes(p)).length);}});
test('revisión operativa sí cambia en fuente y espejo por modificación cubierta',()=>{const path='sisventas/ordenes/order',before={_svReadRevision:1,_svReadOperation:'create-a',estado:'enviada',items:[{productoKey:'product',cantidad:1}]},patch=Operational.plan(path,before,{...before,observacion:'nueva'},'edit-b');assert.equal(patch[path]._svReadRevision,2);assert.equal(patch['sisventas/compras_resumen/ordenes/order']._svReadRevision,2);});
test('eliminar y recrear sin generación durable produce ABA numérico',()=>{const path='sisventas/ordenes/order',a=Operational.plan(path,null,{estado:'enviada',items:[{productoKey:'product',cantidad:1}]},'create-a')[path];assert.equal(a._svReadRevision,1);assert.equal(Operational.plan(path,a,null,'delete-a')[path],null);const b=Operational.plan(path,null,{estado:'enviada',items:[{productoKey:'product',cantidad:2}]},'create-b')[path];assert.equal(b._svReadRevision,a._svReadRevision);assert.notEqual(b._svReadOperation,a._svReadOperation);assert.notEqual(F.sourceDigest(a),F.sourceDigest(b));});
test('enCompra cambia sin revisión física; sólo stockFlowRevision es insuficiente',async()=>{const m=Models.create(),orderKey=await m.newOrderKey('new-manual-order'),before={general:10,enCompra:0,stockFlowRevision:4,_svReadRevision:7},result=await m.plan('manual-order',{operationId:'new-manual-order',orderKey,orderNumber:'OC-0001',providerKey:'provider',provider:{nombre:'Proveedor'},items:[{productKey:'product',quantity:2,unitCost:7}],products:{product:{codigo:'P',nombre:'Producto'}},inventory:{product:before},stamp:100,date:'2026-12-13',actor:'actor'});assert.equal(result.inventory.product.general,10);assert.equal(result.inventory.product.stockFlowRevision,4);assert.equal(result.inventory.product.enCompra,2);const p='sisventas/inventario_operativo/product',composed=Operational.plan(p,before,result.inventory.product,'new-manual-order');assert.equal(composed[p]._svReadRevision,8);});
test('recepción con costo diferente incrementa la revisión y actualiza ambos índices',async()=>{
 const {plan}=await capture('linked'),p='sisventas/ventas/sale',before=plan.preconditions[p],after=plan.patch[p];
 assert.deepEqual([before.costoTotal,after.costoTotal],[14,16]);
 assert.equal(after._svReadRevision,(before._svReadRevision??0)+1);
 assert.equal(after._svReadOperation,plan.operationId);
 const shape=plan.patch[Shape.recordPath(p)],graph=plan.patch[Graph.recordPath(p)];
 assert.deepEqual(shape,Shape.image(p,after));Graph.validateRecord(p,after,graph);
 assert.equal(shape.sourceRevision,after._svReadRevision);
 assert.equal(shape.sourceHash,graph.sourceHash);
 assert.notEqual(F.sourceDigest(before),graph.sourceHash);
});
test('recepción y conciliación de una misma venta conservan el avance y el saldo',async()=>{
 const {orderKey,order,lines,stock,before}=await require('./purchase-order-sale-projection.test.cjs').fixture();
 const api=Models.create(),sale={...before,_svReadRevision:7,_svReadOperation:'previous'};
 const r=await api.plan('receipt',{operationId:'received',orderKey,order,lines,inventory:{product:stock},sale,stamp:200,actor:'actor'});
 const c=await api.plan('order-reconcile',{operationId:'matched',orderKey,order:r.order,inventory:r.inventory,sale:r.sale,
  changes:[{index:0,unitCost:8,providerKey:'provider',provider:'Proveedor'}],stamp:300,actor:'actor'});
 const p='sisventas/ventas/sale';
 for(const [v,revision,id,cost] of [[sale,7,'previous',14],[r.sale,8,'received',16],[c.sale,9,'matched',15]]){
  assert.equal(v._svReadRevision,revision);assert.equal(v._svReadOperation,id);assert.equal(v.costoTotal,cost);
  const shape=Shape.image(p,v);assert.equal(shape.sourceRevision,revision);assert.equal(shape.sourceHash,Graph.image(p,v).sourceHash);
 }
 assert.deepEqual(c.inventory,{});
 const finalInventory={...r.inventory,...c.inventory};
 assert.equal(finalInventory.product.general,11);
 assert.equal(finalInventory.product.stockFlowRevision,2);
});
test('contraejemplo histórico 7549df24 sin incremento: reconstruir salida previa sin marcas',async()=>{
 const {plan}=await capture('linked'),p='sisventas/ventas/sale',before=plan.preconditions[p],after=structuredClone(plan.patch[p]);
 delete after._svReadRevision;delete after._svReadOperation;
 assert.equal(F.sourceDigest(after),'fdc058dadf575cef6e2ec1079571475c0743d765eb96341fc563ec037cb071c2');
 assert.deepEqual([before.costoTotal,after.costoTotal],[14,16]);
 assert.equal(before._svReadRevision,undefined);assert.equal(after._svReadRevision,undefined);
 assert.notEqual(Graph.image(p,before).sourceHash,Graph.image(p,after).sourceHash);
 assert.equal(Shape.image(p,before).sourceRevision,0);assert.equal(Shape.image(p,after).sourceRevision,0);
});
test('cambio monetario preserva hashes de relación pero incrementa sequence de pagos',async()=>{const f=await capture('linked'),before=get(f.before,'sisventas/pagos/pay'),after={...before,monto:before.monto+1},coverage=get(f.before,Index.COVERAGE_PATH),reverse=Index.reverseMetadata('pay',before);assert.deepEqual(Index.reverseMetadata('pay',after),reverse);const delta=Index.planIndexDelta([{key:'pay',before,after,reverseBefore:reverse}],{coverage});assert.equal(delta.coverage.sequence,coverage.sequence+1);assert.equal(delta.coverage.buildDigest,coverage.buildDigest);assert.notEqual(F.sourceDigest(before),F.sourceDigest(after));});
test('borrar/recrear pago conserva contador global sólo si writer usa delta canónico',async()=>{const f=await capture('linked'),before=get(f.before,'sisventas/pagos/pay'),c=get(f.before,Index.COVERAGE_PATH),removed=Index.planIndexDelta([{key:'pay',before,after:null,reverseBefore:Index.reverseMetadata('pay',before)}],{coverage:c}),recreated=Index.planIndexDelta([{key:'pay',before:null,after:before,reverseBefore:null}],{coverage:removed.coverage});assert.equal(recreated.coverage.sequence,c.sequence+2);assert.equal(recreated.coverage.buildDigest,c.buildDigest);assert.equal(recreated.coverage.generation,c.generation);});
test('registro y bucket ausente se crean juntos con incremento de cobertura Graph',async()=>{const f=await capture('standalone'),path='sisventas/ordenes/other-order',raw={numero:'OTHER',ventaFbKey:'sale-other',items:[{productoKey:'product',cantidad:1}]},read=async p=>get(f.before,p),before=get(f.before,Graph.ROOT+'/coverage'),delta=await GraphDelta.delta({changes:[{path,before:null,after:raw}],read});assert.equal(delta[Graph.ROOT+'/coverage'].revision,before.revision+1);assert.equal(delta[Graph.ROOT+'/coverage'].generation,before.generation);assert.ok(delta[Graph.recordPath(path)]);assert.ok(Object.keys(delta).some(p=>p.startsWith(Graph.ROOT+'/refs/')));});
test('bypass directo sin bump permanece indistinguible por testigo de revisión',async()=>{const f=await capture('linked'),path='sisventas/pagos/pay',before=get(f.before,path),modified={...before,monto:before.monto+1},witness=get(f.before,Index.COVERAGE_PATH);assert.notDeepEqual(before,modified);assert.deepEqual(witness,get(f.before,Index.COVERAGE_PATH));assert.equal(Index.reverseMetadata('pay',before).relationDigest,Index.reverseMetadata('pay',modified).relationDigest);});
test('rebuild puro permite ABA si el caller reutiliza generation y sequence',async()=>{const f=await capture('linked'),before=get(f.before,'sisventas/pagos/pay'),coverage=get(f.before,Index.COVERAGE_PATH),rebuilt=Index.buildIndex({pay:{...before,monto:before.monto+1}},{generation:coverage.generation,ready:coverage.ready,sequence:coverage.sequence});assert.deepEqual(rebuilt.coverage,coverage);assert.notEqual(F.sourceDigest(before),F.sourceDigest({...before,monto:before.monto+1}));});
test('Graph real elimina y recrea imagen existente sin ABA si conserva contador global',async()=>{const f=await capture('linked'),tree=structuredClone(f.before),path='sisventas/ordenes/order',source=get(tree,path),image=Graph.recordPath(path),coverage=get(tree,Graph.ROOT+'/coverage');assert.notEqual(get(tree,image),null);const removed=await GraphDelta.delta({changes:[{path,before:source,after:null}],read:async p=>get(tree,p)});assert.equal(removed[image],null);for(const[p,v]of Object.entries(removed))set(tree,p,v);set(tree,path,null);const after={...source,observacion:'recreada'},recreated=await GraphDelta.delta({changes:[{path,before:null,after}],read:async p=>get(tree,p)});assert.equal(recreated[Graph.ROOT+'/coverage'].revision,coverage.revision+2);assert.equal(recreated[Graph.ROOT+'/coverage'].generation,coverage.generation);assert.notEqual(recreated[image].sourceHash,Graph.image(path,source).sourceHash);});
test('alta de pago en bucket previamente ausente avanza cobertura de membresía',async()=>{const f=await capture('linked'),newPayment={ventaId:'V1',monto:1},coverage=get(f.before,Index.COVERAGE_PATH),delta=Index.planIndexDelta([{key:'new-pay',before:null,after:newPayment,reverseBefore:null}],{coverage}),entries=Index.indexEntries('new-pay',newPayment),newBucket=Object.keys(entries).find(p=>p.endsWith('/new-pay')&&get(f.before,p.slice(0,-'/new-pay'.length))===null);assert.ok(newBucket);assert.equal(entries[newBucket],true);assert.equal(delta.coverage.sequence,coverage.sequence+1);assert.equal(delta.coverage.generation,coverage.generation);});
