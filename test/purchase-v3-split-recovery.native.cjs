'use strict';

const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const H=require('./helpers/purchase-split-local-fixture.cjs');
const Native=H.source('test/helpers/purchase-native-runtime.cjs');
const runtime=Native.prerequisites();
let emulator;
function sharedEmulator(){emulator??=Native.openEmulator({runtime});return emulator;}
after(async()=>{const native=await emulator?.catch(()=>undefined);await native?.close();});
const options={concurrency:false,timeout:240000,skip:runtime.missing.length?runtime.missing.join('; '):false};

async function saveDraft(f,id){
  const operationId='native_edicion_ficticia_'+id;
  const projection=f.raw.require('./purchase-relations-projector').create({
    guard:f.backend.guard,store:f.backend.store,
    stageProjection:({scope,plan})=>scope.projectPurchaseRelations(plan),
    actor:id=>({uid:'sv-labor-service',mode:'server',operation:'purchase-relations-project',
      opId:'purchase_projection_'+id,input:{operationId:id}})
  });
  const writer=H.source('js/core/operational-writes.js').create({
    currentUserUid:H.seller,currentRole:'admin',fbAuth:{currentUser:{uid:H.seller}},fbDB:f.db,
    SVOperationalReadModel:H.source('js/core/operational-read-model.js'),
    fbOnValue:f.DB.onValue,crypto:{randomUUID:()=>operationId}
  });
  writer.install({sdk:{ref:f.DB.ref,get:f.DB.get,update:f.DB.update}});
  const path=H.LIST+id;
  const result=await writer.transaction(f.DB.ref(f.db,path),
    row=>({...row,simuladorParaguay:H.draftAfterMaterialization(row.simuladorParaguay)}),
    {purchaseChange:{kind:'list-edit',jointKey:id}});
  assert.equal(result.operationId,operationId);
  const before=await f.native.get('sisventas');
  assert.equal((await projection.process(operationId)).projected,true);
  await writer.waitPurchaseProjection(operationId);
  assert.deepEqual(await f.native.get('sisventas'),before);
  const row=await f.native.get(path);
  assert.equal(row.purchaseProjectionOperationId,operationId);
  assert.equal(row.purchaseOperationId,undefined);
  assert.equal(row.simuladorParaguay.materializedSplitBaseId,H.splitId);
  assert.equal(row.simuladorParaguay.complete,true);
}

test('SDK RTDB: separar, confirmar, recibir y cerrar ambas compras con stock compartido',options,async t=>{
  const source=H.fingerprints();
  t.after(()=>assert.deepEqual(H.fingerprints(),source));
  const f=await Native.create({originals:H.getPurchaseSource(),uid:H.seller,runtime,native:await sharedEmulator()});
  try{
    const get=path=>f.native.get(path);
    const joint=H.LIST+'joint',stock=H.INV+'product';
    const sales=await get('sisventas/ventas'),inventory=await get(stock);
    await f.commit('joint-split',{listKey:'joint'},joint,{operationId:H.splitId});
    const parent=await get(joint);
    assert.equal(parent.estado,'cancelada');
    assert.equal(parent.desagrupada,true);
    assert.deepEqual(await get('sisventas/ventas'),sales);
    assert.deepEqual(await get(stock),inventory);
    const guard=()=>f.raw.require('./purchase-split-reference-guard').check({
      recordKey:'joint',record:parent,read:get
    });
    await assert.rejects(guard(),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE'});
    for(const id of ['A','B']){
      await f.commit('materialize-split',{listKey:id,sourceRevision:parent._svReadRevision,
        sourceOperation:parent._svReadOperation},H.LIST+id);
      assert.equal(await get(H.LIST+id+'/splitBase'),null);
      assert.equal(await get(H.LIST+id+'/simuladorParaguay/rows/0/sourceLine'),'0');
      if(id==='A')await assert.rejects(guard(),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE'});
    }
    await guard();
    for(const [id,cost,quantity] of [['A',2000,2],['B',4500,5]]){
      const preparation=H.LIST+id;
      await saveDraft(f,id);
      const sale=H.SALE+'sale'+id,otherSale=H.SALE+(id==='A'?'saleB':'saleA');
      const other=await get(otherSale);
      await f.commit('apply-costs',{listKey:id},preparation);
      assert.equal(await get(sale+'/costoTotal'),cost);
      assert.equal(await get(sale+'/total'),12100);
      assert.deepEqual(await get(otherSale),other);
      await f.commit('confirm',{listKey:id},preparation);
      assert.equal(await get(stock+'/enCompra'),quantity);
      assert.equal(await get(stock+'/general'),7);
      const orders=await get(preparation+'/ordenesIds');
      assert.equal(orders.length,1);
      assert.equal(await get(H.ORDER+orders[0]+'/ventaFbKey'),'sale'+id);
      assert.equal(await get(H.ORDER+orders[0]+'/total'),cost);
    }
    assert.equal(Object.keys(await get('sisventas/ordenes')).length,2);
    for(const [id,quantity,unitCost,remaining] of [['A',2,1100,3],['B',3,1600,0]]){
      const preparation=H.LIST+id,sale=H.SALE+'sale'+id;
      const [orderKey]=await get(preparation+'/ordenesIds');
      const order=H.ORDER+orderKey;
      const {patch,operationId}=await f.commit('receipt',
        {orderKey,lines:[{index:0,quantity,unitCost,providerKey:'provider'}]},order);
      const received=await get(order),inventory=await get(stock);
      assert.equal(received.recepciones.length,1);
      assert.equal(inventory.enCompra,remaining);
      assert.equal(inventory.general,7);
      assert.equal(inventory.asignaciones['sale'+id].reservado,quantity);
      assert.equal(inventory.asignaciones.saleA.reservado,2);
      assert.equal((await f.issuer.process(operationId)).status,'committed');
      await assert.rejects(f.DB.update(f.DB.ref(f.db),patch),/permission.?denied/i);
      assert.deepEqual(await get(order),received);
      assert.deepEqual(await get(stock),inventory);
      await f.commit('close-purchase',{listKey:id},preparation);
      assert.equal(await get(preparation+'/estado'),'cerrada');
      assert.equal(await get(sale+'/total'),12100);
      assert.equal(await get(sale+'/costoTotal'),quantity*unitCost);
    }
    assert.equal(await get(stock+'/reservado'),5);
    assert.equal(f.metrics.sdkBusinessCommits,11);
    assert.equal(await get('sv_purchase_pending'),null);
    assert.deepEqual(await get(joint),parent);
  }finally{t.diagnostic(JSON.stringify(await f.close()));}
});

test('SDK RTDB: recuperar el remito histórico y rechazar la repetición de la misma escritura',options,async t=>{
  const {originals,orderKey,receiptId}=H.recoveryFixture();
  const f=await Native.create({originals,uid:H.seller,runtime,native:await sharedEmulator()});
  try{
    const get=path=>f.native.get(path),order=H.ORDER+orderKey;
    const a=H.INV+'productA',b=H.INV+'productB';
    const applied=await get(a),pending=await get(b);
    const {operationId,patch,request}=await f.commit('recover-journal',
      {target:'order',key:orderKey},order,{operationId:H.recoveryId,project:false});
    const saved=await get(order),restored=await get(b);
    assert.equal(saved.recepcionPendiente,undefined);
    assert.equal(saved.recepciones.length,1);
    assert.equal(saved.recepciones[0].id,receiptId);
    assert.deepEqual(await get(a),applied);
    assert.equal(restored.general,pending.general+1);
    assert.equal(restored.enCompra,pending.enCompra-1);
    assert.equal((await f.projector.process(operationId)).projected,true);
    assert.deepEqual(await get('sv_purchase_requests/'+operationId),request);
    assert.deepEqual(await f.issuer.process(operationId),{approved:true,alreadyProcessed:true,operationId,status:'committed'});
    assert.equal((await f.projector.process(operationId)).alreadyProcessed,true);
    await assert.rejects(f.DB.update(f.DB.ref(f.db),patch),/permission.?denied/i);
    assert.deepEqual(await get(order),saved);
    assert.deepEqual(await get(a),applied);
    assert.deepEqual(await get(b),restored);
    assert.equal(f.metrics.sdkBusinessCommits,1);
  }finally{t.diagnostic(JSON.stringify(await f.close()));}
});
