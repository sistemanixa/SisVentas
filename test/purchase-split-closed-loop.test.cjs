'use strict';

const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('./helpers/purchase-split-local-fixture.cjs');
const Flow=H.source('test/helpers/purchase-planned-flow.cjs');
const F=H.source('cotizador/sale-financial-dependencies-model.js');
const Graph=H.source('cotizador/sale-delete-target-index.js');
const References=H.source('cotizador/purchase-split-reference-guard.js');

async function firstDraft(flow,id){
  const path=H.LIST+id,operationId='edicion_ficticia_'+id;
  const M=H.source('js/core/operational-read-model.js');
  const Relations=H.source('cotizador/purchase-relations-projector.js');
  const actor={uid:H.seller},events=[];
  const root={currentUserUid:H.seller,currentRole:'admin',fbAuth:{currentUser:actor},fbDB:{},
    SVOperationalReadModel:M,crypto:{randomUUID:()=>operationId},
    fbOnValue(ref,fn){queueMicrotask(()=>fn({val:()=>flow.get(ref)}));return ()=>{};}};
  const writer=H.source('js/core/operational-writes.js').create(root);
  writer.install({sdk:{ref:(_,value)=>value,get:async ref=>({val:()=>flow.get(ref)}),update:async(_,patch)=>{
    events.push(structuredClone(patch));
    const intent=patch['sv_purchase_changes/'+operationId];
    assert.deepEqual(intent.at,{'.sv':'timestamp'});
    H.setPaths(flow.state,{...patch,['sv_purchase_changes/'+operationId]:{...intent,at:Date.now()}});
  }}});
  const result=await writer.transaction(path,current=>({...current,simuladorParaguay:H.draftAfterMaterialization(current.simuladorParaguay)}),
    {purchaseChange:{kind:'list-edit',jointKey:id}});
  const projected=await Relations.prepare({operationId,read:flow.read});
  assert.equal(projected.missing,false);
  assert.ok(Object.keys(projected.patch).every(key=>!key.startsWith('sisventas/')));
  H.setPaths(flow.state,projected.patch);
  await writer.waitPurchaseProjection(operationId);
  assert.equal(result.operationId,operationId);
  assert.equal(events.length,1);
  assert.ok(events[0]['sv_purchase_changes/'+operationId]);
  assert.equal(flow.get(path+'/purchaseProjectionOperationId'),operationId);
  assert.equal(flow.get(path+'/purchaseOperationId'),null);
  assert.equal(flow.get(path+'/splitBase'),null);
  assert.equal(flow.get(path+'/simuladorParaguay/materializedSplitBaseId'),H.splitId);
  assert.equal(flow.get(path+'/simuladorParaguay/complete'),true);
}

test('separar, materializar, confirmar, recibir y cerrar ambas compras conservan el stock compartido',async t=>{
  const before=H.fingerprints();
  t.after(()=>{assert.deepEqual(H.fingerprints(),before,'cambió la fuente probada');t.diagnostic(JSON.stringify({root:H.root,sha256:before}));});
  const flow=await Flow(H.getPurchaseSource()),originPath=H.LIST+'joint';
  const initialStock=flow.get(H.INV+'product');
  const initialSales=flow.get('sisventas/ventas');
  const split=await flow.commit('joint-split',{listKey:'joint'},{operationId:H.splitId});
  assert.equal(split.committed,true);
  const origin=flow.get(originPath);
  assert.equal(origin.estado,'cancelada');
  assert.equal(origin.desagrupada,true);
  assert.deepEqual(flow.get('sisventas/ventas'),initialSales);
  assert.deepEqual(flow.get(H.INV+'product'),initialStock);
  assert.equal(flow.get('sisventas/ordenes'),null);
  const guard=()=>References.check({recordKey:'joint',record:flow.get(originPath),read:flow.read});
  await assert.rejects(guard(),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE'});
  for(const [index,id] of ['A','B'].entries()){
    const receipt=await flow.commit('materialize-split',{
      listKey:id,sourceRevision:origin._svReadRevision,sourceOperation:origin._svReadOperation
    });
    assert.equal(receipt.committed,true);
    assert.equal(flow.get(H.LIST+id+'/splitBase'),null);
    assert.equal(flow.get(H.LIST+id+'/simuladorParaguay/complete'),false);
    assert.equal(flow.get(H.LIST+id+'/simuladorParaguay/rows/0/sourceLine'),'0');
    assert.deepEqual(flow.get(originPath),origin);
    if(index===0)await assert.rejects(guard(),{code:'SV_PURCHASE_SPLIT_BASE_IN_USE'});
  }
  await guard();
  for(const [id,cost,expectedStock] of [['A',2000,2],['B',4500,5]]){
    await firstDraft(flow,id);
    const other=id==='A'?'B':'A';
    const otherBefore=flow.get(H.SALE+'sale'+other);
    assert.equal((await flow.commit('apply-costs',{listKey:id})).committed,true);
    assert.equal(flow.get(H.SALE+'sale'+id+'/costoTotal'),cost);
    assert.equal(flow.get(H.SALE+'sale'+id+'/total'),12100);
    assert.deepEqual(flow.get(H.SALE+'sale'+other),otherBefore);
    const confirmBody={listKey:id,expectedHash:F.sourceDigest(flow.get(H.LIST+id))};
    const confirmOptions={operationId:'confirm_ficticio_'+id};
    const receipt=await flow.commit('confirm',confirmBody,confirmOptions);
    assert.equal(receipt.committed,true);
    assert.equal(flow.get(H.INV+'product/enCompra'),expectedStock);
    assert.equal(flow.get(H.INV+'product/general'),7);
    assert.equal(flow.get(H.SALE+'sale'+id+'/responsableUid'),H.seller);
    const orderKeys=flow.get(H.LIST+id+'/ordenesIds');
    assert.equal(orderKeys.length,1);
    assert.equal(flow.get(H.ORDER+orderKeys[0]+'/ventaFbKey'),'sale'+id);
    assert.equal(flow.get(H.ORDER+orderKeys[0]+'/total'),cost);
    assert.deepEqual(await flow.commit('confirm',confirmBody,confirmOptions),receipt);
    assert.deepEqual(flow.get(H.LIST+id+'/ordenesIds'),orderKeys);
    assert.equal(flow.get(H.INV+'product/enCompra'),expectedStock);
  }
  assert.equal(Object.keys(flow.get('sisventas/ordenes')).length,2);
  for(const [id,quantity,unitCost,remaining] of [['A',2,1100,3],['B',3,1600,0]]){
    const orderKey=flow.get(H.LIST+id+'/ordenesIds')[0],path=H.ORDER+orderKey;
    const receiveBody={orderKey,expectedHash:F.sourceDigest(flow.get(path)),
      lines:[{index:0,quantity,unitCost,providerKey:'provider'}]};
    const options={operationId:'recibir_ficticio_'+id};
    await assert.rejects(()=>flow.commit('receipt',receiveBody,{...options,loseAck:true}),/acknowledgement lost/i);
    const received=flow.get(path),stock=flow.get(H.INV+'product');
    assert.equal(received.recepciones.length,1);
    assert.equal(stock.enCompra,remaining);
    assert.equal(stock.general,7);
    assert.equal(stock.asignaciones['sale'+id].reservado,quantity);
    assert.equal(stock.asignaciones.saleA.reservado,2);
    assert.equal((await flow.commit('receipt',receiveBody,options)).committed,true);
    assert.deepEqual(flow.get(path),received);
    assert.deepEqual(flow.get(H.INV+'product'),stock);
    assert.equal((await flow.commit('close-purchase',{listKey:id})).committed,true);
    assert.equal(flow.get(H.LIST+id+'/estado'),'cerrada');
    assert.equal(flow.get(H.SALE+'sale'+id+'/total'),12100);
    assert.equal(flow.get(H.SALE+'sale'+id+'/costoTotal'),quantity*unitCost);
  }
  assert.equal(flow.get(H.INV+'product/reservado'),5);
  assert.equal(flow.commits.length,11);
  assert.equal(flow.get('sv_purchase_pending'),null);
  assert.equal(flow.get(Graph.CONFIG+'/ready'),true);
  assert.deepEqual(flow.get(originPath),origin);
});

test('recuperación histórica con acuse perdido conserva el remito y no reaplica inventario al reingresar',async t=>{
  const before=H.fingerprints();
  t.after(()=>{assert.deepEqual(H.fingerprints(),before,'cambió la fuente probada');});
  const seed=H.recoveryFixture(),flow=await Flow(seed.originals),path=H.ORDER+seed.orderKey;
  const alreadyApplied=flow.get(H.INV+'productA'),notYetApplied=flow.get(H.INV+'productB');
  const body={target:'order',key:seed.orderKey,expectedHash:F.sourceDigest(flow.get(path))};
  await assert.rejects(()=>flow.commit('recover-journal',body,{operationId:H.recoveryId,loseAck:true}),/acknowledgement lost/i);
  const saved=flow.get(path),after=flow.get(H.INV+'productB');
  assert.equal(saved.recepcionPendiente,undefined);
  assert.equal(saved.recepciones.length,1);
  assert.equal(saved.recepciones[0].id,seed.receiptId);
  assert.deepEqual(flow.get(H.INV+'productA'),alreadyApplied);
  assert.equal(after.general,notYetApplied.general+1);
  assert.equal(after.enCompra,notYetApplied.enCompra-1);
  assert.equal((await flow.commit('recover-journal',body,{operationId:H.recoveryId})).committed,true);
  assert.deepEqual(flow.get(path),saved);
  assert.deepEqual(flow.get(H.INV+'productB'),after);
  assert.deepEqual(flow.get(H.INV+'productA'),alreadyApplied);
  assert.equal(flow.commits.length,1);
  await assert.rejects(()=>flow.commit('recover-journal',{...body,expectedHash:'0'.repeat(64)},{operationId:H.recoveryId}),/Changed operation/);
});
