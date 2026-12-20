'use strict';
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.SVPurchaseApprovedWritesFactory=factory;})(typeof window==='object'?window:globalThis,function create({sdk,db,session,descriptor,makeId,allowed,timeoutMs=30000,subscribeSessionEnd=()=>()=>{}}){
 if(!sdk||typeof sdk.update!=='function'||typeof sdk.onValue!=='function'||typeof sdk.ref!=='function'||typeof session!=='function'||!descriptor||typeof allowed!=='function'||typeof makeId!=='function')throw Error('El guardado de Compras no está preparado.');
 const wire=typeof module==='object'&&module.exports?require('./purchase-approved-wire.v1'):globalThis.SVPurchaseApprovedWire;
 if(typeof wire?.buildPatch!=='function')throw Error('El guardado de Compras no está preparado.');
 let busy=false;
 const fail=(message,code)=>Object.assign(Error(message),{code});
 const canonical=value=>value==null?'null':typeof value!=='object'?JSON.stringify(value):'{'+Object.keys(value).filter(key=>value[key]!=null).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 const current=()=>{const value=session();if(!value?.uid||typeof value.role!=='string'||!Number.isSafeInteger(value.permissionRevision)||value.permissionRevision<0||!value.authorityRevision)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');return JSON.stringify([value.uid,value.role,value.permissionRevision,value.accessVersion??null,value.authorityRevision,canonical(value.permissions),value.paymentHistorySession??null]);};
 function bounded(promise){let timer,stop=()=>{};const ended=new Promise((_,reject)=>{stop=subscribeSessionEnd(()=>reject(fail('La sesión cambió.','SV_PURCHASE_SESSION')));});return Promise.race([promise,ended,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('El guardado sigue pendiente. Volvé a revisar esta misma operación.','SV_PURCHASE_APPROVAL_PENDING')),timeoutMs);})]).finally(()=>{clearTimeout(timer);stop();});}
 function wait(path,captured,accept=value=>value!==null){return new Promise((resolve,reject)=>{
  let stop=()=>{},stopSession=()=>{},done=false,timer;
  function finish(error,value){if(done)return;done=true;clearTimeout(timer);stop();stopSession();error?reject(error):resolve(value);}
  timer=setTimeout(()=>finish(fail('El guardado sigue pendiente. Volvé a revisar esta misma operación.','SV_PURCHASE_APPROVAL_PENDING')),timeoutMs);
  try{if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');const end=subscribeSessionEnd(()=>finish(fail('La sesión cambió.','SV_PURCHASE_SESSION')));stopSession=end;if(done){stopSession();return;}const unsubscribe=sdk.onValue(sdk.ref(db,path),snapshot=>{try{if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');const value=snapshot.val();if(accept(value))finish(null,value);}catch(error){finish(error);}},error=>finish(error));stop=unsubscribe;if(done)stop();}catch(error){finish(error);}
 });}
 const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{8,160}$/.test(id);
 const wrongOrigin=()=>fail('Verificá la compra con el rol que inició el guardado. Si cambió, solicitá revisión.','SV_PURCHASE_UNRESOLVED');
 function sameAuthority(value,actor){
  return value?.role===actor.role&&value.permissionRevision===actor.permissionRevision&&
   (value.accessVersion??null)===(actor.accessVersion??null);
 }
 // Only the remote input crosses the RTDB boundary. Keep local journal comparisons exact.
 function sameStoredInput(remote,local){
  if(!remote||!local||typeof remote!=='object'||typeof local!=='object'||Array.isArray(remote)||Array.isArray(local))return false;
  const snapshot=typeof module==='object'&&module.exports?require('./purchase-source-snapshot.v1'):globalThis.SVPurchaseSourceSnapshot;
  if(typeof snapshot?.normalize!=='function')return false;
  try{
   const stored=snapshot.normalize(remote),sent=snapshot.normalize(local);
   return stored!==null&&sent!==null&&canonical(stored)===canonical(sent);
  }catch{return false;}
 }
 function checkOriginal(value,pending,actor){
  if(value?.schema!==1||value.operationId!==pending.operationId||value.actorUid!==actor.uid||
     value.kind!==pending.kind||value.kind==='resolve'||value.paymentHistorySession!==pending.paymentHistorySession||
     !sameStoredInput(value.input,pending.input))
   throw fail('No se pudo verificar el pedido original. Conservamos el intento para revisión.','SV_PURCHASE_REQUEST_INVALID');
  if(value.role!==actor.role)throw wrongOrigin();
 }
 // An explicit rejection can be older than the response we are recovering.
 // Only the original operation's marker is relevant. Never query the global active order.
 async function verifyRejection(receipt,id){
  if(receipt.schema!==1||receipt.approvalId!==id||receipt.rejected!==true)
   throw fail('El resultado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
  let marker;
  try{marker=(await bounded(sdk.get(sdk.ref(db,'sv_purchase_pending/'+id)))).val();}
  catch(error){
   if(error?.code==='SV_PURCHASE_SESSION')throw error;
   throw fail('No se pudo verificar el guardado. Conservamos el intento.','SV_PURCHASE_APPROVAL_PENDING');
  }
  if(marker!==null)throw fail('La compra sigue pendiente de revisión. Conservamos el intento.','SV_PURCHASE_APPROVAL_PENDING');
 }
 async function execute({kind,input}){
  if(busy)throw fail('Ya se está guardando esta compra.','SV_PURCHASE_BUSY');busy=true;
  try{
   const captured=current(),actor=session(),prior=descriptor.get(actor.uid);if(!allowed(actor,kind,input))throw fail('Tu rol no permite esta acción de Compras. Revisá los permisos en Roles.','SV_PURCHASE_DENIED');
   // A legacy descriptor may only be reconciled against its original request.
   if(prior&&(prior.originRole!==actor.role||prior.resolutionId!==undefined))throw fail('Verificá el intento pendiente antes de guardar.','SV_PURCHASE_UNRESOLVED');
   if(prior&&(prior.paymentHistorySession!==actor.paymentHistorySession||prior.kind!==kind||canonical(prior.input)!==canonical(input)))throw fail('Primero resolvé el guardado pendiente.','SV_PURCHASE_UNRESOLVED');
   const pending=prior||{originRole:actor.role,...(actor.paymentHistorySession?{paymentHistorySession:actor.paymentHistorySession}:{}),operationId:makeId(),kind,input:JSON.parse(JSON.stringify(input)),phase:'request'};
   if(!validId(pending.operationId))throw fail('La operación no es válida.','SV_PURCHASE_INPUT');
   function checkIntent(){
    if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
    const live=descriptor.get(actor.uid);
    // El descriptor local es JSON propio. No aplicar equivalencias de RTDB al intento guardado.
    if(!live||JSON.stringify(live)!==JSON.stringify(pending))
     throw fail('Cambió la operación pendiente.','SV_PURCHASE_UNRESOLVED');
   }
   if(prior&&pending.phase==='request'&&typeof sdk.get==='function'){
    const value=(await bounded(sdk.get(sdk.ref(db,'sv_purchase_requests/'+pending.operationId)))).val();
    checkIntent();checkOriginal(value,pending,actor);
   }
   if(prior)checkIntent();
   if(!prior){descriptor.set(actor.uid,pending);try{await bounded(sdk.update(sdk.ref(db),{['sv_purchase_requests/'+pending.operationId]:{schema:1,...(actor.paymentHistorySession?{paymentHistorySession:actor.paymentHistorySession}:{}),operationId:pending.operationId,actorUid:actor.uid,role:actor.role,permissionRevision:actor.permissionRevision,accessVersion:actor.accessVersion??null,kind,input:pending.input}}));}catch(error){if(error.code==='SV_PURCHASE_SESSION')throw error;throw fail('Hay que verificar el pedido de guardado antes de reintentar.','SV_PURCHASE_REQUEST_UNCONFIRMED');}}
   if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
   // Approval and receipt are point listeners, never polling or HTTP fallback.
   const approval=await wait('sv_purchase_approvals/'+pending.operationId,captured);
   if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
   checkIntent();
   if(![1,2].includes(approval.schema)||approval.operationId!==pending.operationId||approval.actorUid!==actor.uid)throw fail('No se pudo verificar el guardado.','SV_PURCHASE_APPROVAL_INVALID');
   if(prior&&approval.role!==actor.role)throw wrongOrigin();
   // Las respuestas terminales históricas no llevan sesión. Una marca ajena nunca libera el intento.
   if(approval.paymentHistorySession!==actor.paymentHistorySession&&!(approval.status==='rejected'&&approval.paymentHistorySession===undefined))throw fail('El modo de Compras cambió. Verificá el intento.','SV_PURCHASE_APPROVAL_INVALID');
   if(approval.status==='rejected'){descriptor.remove(actor.uid);throw fail(approval.message||'La compra requiere revisión.','SV_PURCHASE_APPROVAL_REJECTED');}
   if(!['committing','projecting'].includes(pending.phase)){
    // Verificar puede consultar un recibo histórico. Sólo el envío del lote exige autoridad actual.
    if(!sameAuthority(approval,actor))throw fail('La autorización cambió. Verificá el guardado antes de continuar.','SV_PURCHASE_APPROVAL_PENDING');
    pending.phase='committing';descriptor.set(actor.uid,pending);
    const patch=wire.buildPatch(approval);
    if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
    try{await bounded(sdk.update(sdk.ref(db),patch));}catch(error){
     if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
     // A denied attempt is not a terminal receipt. Keep the same operation for verification.
     if(error?.code==='PERMISSION_DENIED')throw fail('El servidor rechazó el intento de guardado. Verificá esta compra antes de volver a guardar.','SV_PURCHASE_APPROVAL_PENDING');
     // A lost acknowledgement must be resolved by receipt, never a new write.
    }
   }
   const receipt=await wait('sv_purchase_receipts/'+pending.operationId,captured);
   checkIntent();
   if(receipt.operationId!==pending.operationId||receipt.actorUid!==actor.uid)throw fail('El resultado del guardado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
   if(receipt.committed===false&&receipt.rejected===true){
    await verifyRejection(receipt,pending.operationId);
    checkIntent();descriptor.remove(actor.uid);
    throw fail(receipt.message||'El guardado no se realizó. Podés volver a guardar.','SV_PURCHASE_NOT_COMMITTED');
   }
   if(receipt.committed!==true)throw fail('El resultado del guardado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
   pending.phase='projecting';descriptor.set(actor.uid,pending);
   await wait('sv_purchase_pending/'+pending.operationId,captured,value=>value===null);
   checkIntent();descriptor.remove(actor.uid);return receipt;
  }finally{busy=false;}
 }
 async function resolvePending(expectedOperationId){
  if(busy)throw fail('Ya se está verificando esta compra.','SV_PURCHASE_BUSY');busy=true;
  try{
   const captured=current(),actor=session(),pending=descriptor.get(actor.uid);if(pending&&!allowed(actor,'resolve',{targetOperationId:pending.operationId},pending))throw fail('Tu rol no permite esta acción de Compras. Revisá los permisos en Roles.','SV_PURCHASE_DENIED');if(expectedOperationId!==undefined&&pending?.operationId!==expectedOperationId)throw fail('Cambió la operación pendiente.','SV_PURCHASE_UNRESOLVED');if(!pending)return{pending:false};
   if(pending.originRole!==undefined&&pending.originRole!==actor.role)throw wrongOrigin();
   if(!validId(pending.operationId)||!['request','committing','projecting'].includes(pending.phase)||
      (pending.resolutionId!==undefined&&(!validId(pending.resolutionId)||pending.resolutionId===pending.operationId)))
    throw fail('La verificación no es válida.','SV_PURCHASE_INPUT');
   if(typeof sdk.get!=='function')throw fail('No se puede verificar el guardado todavía.','SV_PURCHASE_NOT_READY');
   function checkResolution(){
    if(current()!==captured)throw fail('La sesión cambió.','SV_PURCHASE_SESSION');
    const live=descriptor.get(actor.uid);
    if(!live||JSON.stringify(live)!==JSON.stringify(pending))throw fail('Cambió la operación pendiente.','SV_PURCHASE_UNRESOLVED');
   }
   async function readRequest(id){
    const value=(await bounded(sdk.get(sdk.ref(db,'sv_purchase_requests/'+id)))).val();
    checkResolution();return value;
   }
   // Do not infer ownership from session storage. The original remains authoritative
   // across reloads and cutovers, even for descriptors written before originRole.
   const previousId=pending.resolutionId;
   const existing=previousId?await readRequest(previousId):null;
   if(previousId)checkResolution();
   const original=await readRequest(pending.operationId);
   checkResolution();checkOriginal(original,pending,actor);
   const id=previousId||makeId(),path='sv_purchase_requests/'+id;
   if(!validId(id)||id===pending.operationId)throw fail('La verificación no es válida.','SV_PURCHASE_INPUT');
   const request=previousId?existing:await readRequest(id);
   checkResolution();
   if(request===null){
    if(!previousId){
     pending.resolutionId=id;descriptor.set(actor.uid,pending);checkResolution();
    }
    await bounded(sdk.update(sdk.ref(db),{[path]:{schema:1,operationId:id,actorUid:actor.uid,role:actor.role,permissionRevision:actor.permissionRevision,accessVersion:actor.accessVersion??null,kind:'resolve',input:{targetOperationId:pending.operationId}}}));
    checkResolution();
   }else if(!previousId||request?.schema!==1||request.operationId!==id||request.actorUid!==actor.uid||request.kind!=='resolve'||
            request.input?.targetOperationId!==pending.operationId||!sameAuthority(request,actor))
    throw fail('La verificación cambió. Conservamos el intento para revisión.','SV_PURCHASE_REQUEST_INVALID');
   const result=await wait('sv_purchase_approvals/'+id,captured);
   checkResolution();
   if(result?.schema!==1||result.operationId!==id||result.actorUid!==actor.uid||result.status!=='resolved'||
      result.targetOperationId!==pending.operationId||typeof result.committed!=='boolean'||!sameAuthority(result,actor))
    throw fail('El resultado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
   const receipt=await wait('sv_purchase_receipts/'+pending.operationId,captured);
   checkResolution();
   if(receipt?.schema!==1||receipt.approvalId!==pending.operationId||receipt.operationId!==pending.operationId||
      receipt.actorUid!==actor.uid||receipt.committed!==result.committed||receipt.committed&&receipt.rejected===true)
    throw fail('El resultado requiere revisión.','SV_PURCHASE_RECEIPT_INVALID');
   if(receipt.committed===true)await wait('sv_purchase_pending/'+pending.operationId,captured,value=>value===null);
   else await verifyRejection(receipt,pending.operationId);
   checkResolution();descriptor.remove(actor.uid);return{pending:false,committed:receipt.committed};
  }finally{busy=false;}
 }
 return Object.freeze({execute,resolvePending});
});
