'use strict';
const Joint=require('./purchase-relations-projector'),Commercial=require('./purchase-commercial-event-contract');
function create({store,joint,commercial,enabled=false}){
 if(typeof store?.read!=='function'||typeof joint?.process!=='function')throw Error('El receptor de Compras no está preparado.');
 return Object.freeze({async process(operationId){
  const intent=await store.read('sv_purchase_changes/'+operationId);
  if(intent?.schema===1){Joint.validateIntent(intent,operationId);return joint.process(operationId);}
  if(!enabled||typeof commercial?.process!=='function')throw Error('La operación de Compras no está habilitada.');
  Commercial.validateIntent(intent,operationId);return commercial.process(operationId);
 }});
}
module.exports=Object.freeze({create});
