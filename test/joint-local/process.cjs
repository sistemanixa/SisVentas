'use strict';
const {open}=require('./store.cjs');
const db=open(process.argv[2]);
process.once('message',({action,request})=>{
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
