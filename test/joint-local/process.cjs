'use strict';
const {open}=require('./store.cjs');
const db=open(process.argv[2]);
process.once('message',async ({action,request})=>{
 if(action==='replay'){
  const unexpected=()=>{throw Error('Unexpected driver call on replay');};
  let reply;
  try{
   const client=require('../../cotizador/purchase-receipt-internal-consumer-v4').create({
    Adapter:require('../../js/core/purchase-order-receipt-adapter.v1'),
    Projection:require('../../js/core/purchase-order-sale-projection.v1'),
    Joint:require('../../js/core/v4/receipt-joint'),readFresh:db.readFresh,
    authenticatedActor:async()=>({uid:'actor',claims:{uid:'actor',svAccessVersion:8}}),
    conditionalDriver:{commit:unexpected,resolve:unexpected}
   });
   reply=await client.annul(request);
  }catch(e){reply={code:e.code||e.message};}
  db.close();process.send(reply);process.disconnect();return;
 }
 if(action==='resolve'){const ack=db.resolve(request);db.close();process.send({ack});process.disconnect();return;}
 process.once('message',()=>{
  try{
   if(action==='changed'){
    const {DatabaseSync}=require('node:sqlite'),other=new DatabaseSync(process.argv[2]);
    other.exec("UPDATE fixture SET body=json_set(body,'$.sisventas.config.stockFlow.cutId','changed') WHERE id=1");
    other.close();
   }
   const result=db.commit(request,action==='expired'?()=>request.expiresAt:Date.now,stage=>{if(action===stage)process.exit(41);});
   if(action==='lost')process.exit(42);
   process.send({ack:result});
  }catch(e){process.send({code:e.code||e.message});}
  finally{db.close();process.disconnect();}
 });
 process.send({ready:true});
});
