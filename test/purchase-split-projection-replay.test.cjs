'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),Flow=require('./helpers/purchase-planned-flow.cjs'),H=require('./helpers/purchase-split-local-fixture.cjs'),F=require('../cotizador/sale-financial-dependencies-model');
for(const kind of ['joint-split','recover-journal'])test(kind+' lost ACK before projection recovers same ID with one source commit',async t=>{
 const seed=kind==='joint-split'?{originals:H.getPurchaseSource(),path:H.LIST+'joint',body:{listKey:'joint'},id:H.splitId}:((v)=>({...v,path:H.ORDER+v.orderKey,body:{target:'order',key:v.orderKey},id:H.recoveryId}))(H.recoveryFixture());
 const flow=await Flow(seed.originals),body={...seed.body,expectedHash:F.sourceDigest(flow.get(seed.path))},stockBefore=flow.get('sisventas/inventario_operativo');
 await a.rejects(()=>flow.commit(kind,body,{operationId:seed.id,loseAckBeforeProjection:true}),/lost before projection/);
 a.equal(flow.commits.length,1);a.equal(flow.get('sv_purchase_pending/'+seed.id),true);a.equal(flow.get('sv_purchase_receipts/'+seed.id).committed,true);
 const committed=flow.get('sisventas');
 const receipt=await flow.commit(kind,body,{operationId:seed.id});a.equal(receipt.committed,true);a.equal(flow.commits.length,1);a.equal(flow.get('sv_purchase_pending/'+seed.id),null);a.deepEqual(flow.get('sisventas'),committed);
 await flow.commit(kind,body,{operationId:seed.id});a.equal(flow.commits.length,1);a.deepEqual(flow.get('sisventas'),committed);
 await a.rejects(()=>flow.commit(kind,{...body,expectedHash:'0'.repeat(64)},{operationId:seed.id}),/Changed operation/);a.equal(flow.commits.length,1);
 if(kind==='joint-split')a.deepEqual(flow.get('sisventas/inventario_operativo'),stockBefore);
 else {a.equal(flow.get(seed.path).recepciones.length,1);a.equal(flow.get(seed.path).recepciones[0].id,seed.receiptId);}
 const modules=flow.backendReport();if(process.env.SV_PURCHASE_BACKEND_ROOT){a.ok(modules.some(m=>m.file==='purchase-business-planner.js'));a.ok(modules.some(m=>m.file==='purchase-split-recovery-input.js'));t.diagnostic(JSON.stringify({raw:true,modules:modules.length,notRulesOrSDK:true}));}
});
