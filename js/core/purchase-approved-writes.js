'use strict';
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.SVPurchaseApprovedWritesFactory=factory;})(typeof window==='object'?window:globalThis,function create({sdk,db,session,descriptor,makeId,timeoutMs=30000}){
 if(!sdk||typeof sdk.update!=='function'||typeof sdk.onValue!=='function'||typeof sdk.ref!=='function'||typeof session!=='function'||!descriptor||typeof makeId!=='function')throw Error('El guardado de Compras no está preparado.');
 let busy=false;
 const fail=(message,code)=>Object.assign(Error(message),{code});
 const current=()=>{const value=session();if(!value?.uid||value.role!=='admin'||!Number.isSafeInteger(value.permissionRevision)||value.permissionRevision<0||!value.authorityRevision)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');return JSON.stringify([value.uid,value.role,value.permissionRevision,value.accessVersion??null,value.authorityRevision]);};
 function wait(path,captured){return new Promise((resolve,reject)=>{
  let stop=()=>{},done=false,timer;
  function finish(error,value){if(done)return;done=true;clearTimeout(timer);stop();error?reject(error):resolve(value);}
  timer=setTimeout(()=>finish(fail('El guardado sigue pendiente. Volvé a revisar esta misma operación.','SV_PURCHASE_APPROVAL_PENDING')),timeoutMs);
  try{const unsubscribe=sdk.onValue(sdk.ref(db,path),snapshot=>{try{if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');const value=snapshot.val();if(value!==null)finish(null,value);}catch(error){finish(error);}},error=>finish(error));stop=unsubscribe;if(done)stop();}catch(error){finish(error);}
 });}
 async function execute({kind,input}){
  if(busy)throw fail('Ya se está guardando esta compra.','SV_PURCHASE_BUSY');busy=true;
  try{
   const captured=current(),actor=session(),prior=descriptor.get(actor.uid);
   if(prior&&(prior.kind!==kind||JSON.stringify(prior.input)!==JSON.stringify(input)))throw fail('Primero resolvé el guardado pendiente.','SV_PURCHASE_UNRESOLVED');
   const pending=prior||{operationId:makeId(),kind,input:JSON.parse(JSON.stringify(input)),phase:'request'};
   if(!/^[A-Za-z0-9_-]{8,160}$/.test(pending.operationId))throw fail('La operación no es válida.','SV_PURCHASE_INPUT');
   if(!prior){descriptor.set(actor.uid,pending);try{await sdk.update(sdk.ref(db),{['sv_purchase_requests/'+pending.operationId]:{schema:1,operationId:pending.operationId,actorUid:actor.uid,role:actor.role,permissionRevision:actor.permissionRevision,accessVersion:actor.accessVersion??null,kind,input:pending.input}});}catch(error){throw fail('Hay que verificar el pedido de guardado antes de reintentar.','SV_PURCHASE_REQUEST_UNCONFIRMED');}}
   if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
   // Approval and receipt are point listeners, never polling or HTTP fallback.
   const approval=await wait('sv_purchase_approvals/'+pending.operationId,captured);
   if(approval.status==='rejected')throw fail(approval.message||'La compra requiere revisión.','SV_PURCHASE_APPROVAL_REJECTED');
   if(approval.schema!==1||approval.operationId!==pending.operationId||approval.actorUid!==actor.uid||!approval.patch||typeof approval.patch!=='object'||Array.isArray(approval.patch))throw fail('No se pudo verificar el guardado.','SV_PURCHASE_APPROVAL_INVALID');
   if(pending.phase!=='committing'){
    pending.phase='committing';descriptor.set(actor.uid,pending);
    try{await sdk.update(sdk.ref(db),approval.patch);}catch(error){/* A lost acknowledgement must be resolved by receipt, never a new write. */}
   }
   const receipt=await wait('sv_purchase_receipts/'+pending.operationId,captured);
   if(receipt.operationId!==pending.operationId||receipt.actorUid!==actor.uid||receipt.committed!==true)throw fail('El resultado del guardado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
   descriptor.remove(actor.uid);return receipt;
  }finally{busy=false;}
 }
 return Object.freeze({execute});
});
