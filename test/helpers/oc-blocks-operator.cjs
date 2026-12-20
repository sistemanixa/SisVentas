'use strict';
const a=require('node:assert/strict');

const {wire}=require('./v4-oc-lease-local.cjs');

const Adapter=require('../../js/core/purchase-order-receipt-adapter.v1'),Joint=require('../../js/core/v4/receipt-joint');
const Projection=require('../../js/core/purchase-order-sale-projection.v1');
const F=require('../../cotizador/sale-financial-dependencies-model');
const buckets=['sv_client_accounts/v1/search/all','sv_client_accounts/v1/search/u_u','sv_client_accounts/v1/searchByStatus/all',
 'sv_client_accounts/v1/searchByStatus/u_u',...['all','collection','payments','u_u'].map(scope=>'sv_commercial_pages/v1/search/'+scope)];
async function capture(x,purpose,send){
 const {orderKey}=x,readFresh=async p=>wire((x.readPoint||x.db.point)(p)),order=await readFresh('sisventas/ordenes/'+orderKey);
 const common={capture:()=>actor,current:()=>x.sessionId===session&&require("node:util").isDeepStrictEqual(actor.claims,x.current()),databaseId:'synthetic-A',cutId:'fixture-cut',readFresh,operationId:()=>purpose+'01'};
 const actor={uid:'u',claims:x.current()},memory=new Map();
 const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 const session=x.sessionId,run=send?p=>p:a.rejects;let command;
 const captureOnly=send||(async intent=>{command=intent;throw Error('stop before publish');});
 if(purpose==='receipt'){
  const port=Joint.client(captureOnly,q=>readFresh('sv_purchase_receipt_origins/v1/'+q.operationId)).create({current:common.current,actor,cutId:common.cutId});
  const adapter=Adapter.create({...common,...port,canReceive:common.current,pendingStorage:storage,projectSale:Projection.create()});
  const plan=await adapter.prepare({orderKey,expectedRevision:order._svReadRevision,lines:[
   {index:0,quantity:2,expectedItem:order.items[0],unitCost:22,providerKey:'fixture',provider:'Proveedor ficticio'}]});
  await run(adapter.commit(plan),{code:'SV_OC_RECEIPT_UNCONFIRMED'});
 }else{
  const client=require('../../js/core/v4/receipt-annul-session').create({...common,storage,sendIntent:captureOnly});
  await run(client.submit({orderKey,expectedHash:F.sourceDigest(order),declaration:{kind:'incorrect-entry',reason:'Ingreso incorrecto ficticio',
   receiptIds:['receipt01'],quantities:[{index:0,quantity:2}],custody:'none-affected',priorEffect:'not-reversed'}}),{code:'SV_OC_ANNUL_UNCONFIRMED'});
 }
 if(send){a.equal(memory.size,0);return;}a.ok(command);return command;
}
module.exports={capture,buckets};
