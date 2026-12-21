(function(root,factory){
 'use strict';const create=factory();
 if(typeof module==='object'&&module.exports)module.exports={create};
 if(root&&!root.SVFinancialCommands)root.SVFinancialCommands=create(root);
})(typeof window==='object'?window:null,function(){
 'use strict';
 const fail=(code,message,statusCode)=>Object.assign(Error(message),{code,...(statusCode?{statusCode,httpStatus:statusCode}:{})});
 const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
 function canonical(value){if(value==null)return'null';if(Array.isArray(value))return'['+value.map(canonical).join(',')+']';if(typeof value==='object')return'{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';return JSON.stringify(value);}
 return function create(root){
  let capabilities=null,paymentCheck=null,remembered=new WeakMap();const pending=new Map();
  function capture(){
   const uid=root.currentUserUid,auth=root.fbAuth,user=auth?.currentUser,db=root.fbDB,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0,view=root._impersonacionOriginal,valid=root.svCapturarContextoOperacion?.();
   function check(){
    if(view||root._impersonacionOriginal)throw fail('SV_LABOR_PREVIEW','Volvé a tu cuenta para guardar.',403);
    if(!uid||!user||user.uid!==uid||root.currentUserUid!==uid||root.fbAuth!==auth||root.fbDB!==db||root.fbAuth?.currentUser!==user||root.currentRole!==role||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||(root._svOperacionesSesionEpoch||0)!==epoch||valid&&!valid())throw fail('SV_LABOR_SESSION','La sesión cambió. Revisá el estado antes de reintentar.',403);
   }
   check();return {uid,auth,user,db,role,revision,epoch,check};
  }
  function same(a,b){return a.uid===b.uid&&a.auth===b.auth&&a.db===b.db&&a.user===b.user&&a.role===b.role&&a.revision===b.revision&&a.epoch===b.epoch;}
  async function network(task,check){
   if(root.SVForegroundSession?.waitVisible)await root.SVForegroundSession.waitVisible();check();
   if(root.navigator?.onLine===false)throw fail('SV_FINANCIAL_OFFLINE','Sin conexión. Reintentá cuando vuelva Internet.',503);
   let release;try{release=root.SVForegroundSession?.holdDatabase?.();return await task();}finally{try{release?.();}catch(_){/* No cambia un acuse confirmado. */}}
  }
  async function request(path,body,session,{capability=false,orderDelete=false,signal,onAnnulConflict}={}){
   let attempted=false;
   const check=()=>{signal?.throwIfAborted();session.check();};
   try{
    check();const purchase=orderDelete||['/compras/ordenes/eliminar','/compras/ordenes/anular'].includes(path),base=String((purchase?root.SISVENTAS_FUNCTIONS?.comprasRevisadas:null)||root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
    if(!base||typeof root.fetch!=='function'||typeof root.SVServiceAuth?.headers!=='function')throw fail('SV_FINANCIAL_SERVICE','No se pudo conectar con el guardado seguro.',503);
    const serialized=JSON.stringify(body);if(new TextEncoder().encode(serialized).byteLength>16*1024*1024)throw fail('SV_LABOR_SIZE','El guardado supera el tamaño permitido.',400);
    const {response,data}=await network(async()=>{
     // Acquire after foreground waiting; an earlier token can expire while hidden.
     for(let refresh=0;refresh<2;refresh++){
      const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'},refresh===1);check();
      attempted=!capability;
      const response=await root.fetch(base+path,{method:'POST',headers,body:serialized,cache:'no-store',...(signal?{signal}:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?{signal:AbortSignal.timeout(capability?20000:90000)}:{})});
      check();
      // Authentication rejects before business execution. Retry only that explicit
      // rejection, once, with the identical command body/ID; never retry lost ACKs.
      const data=await response.json().catch(()=>null);check();
      if(response.status===401&&refresh===0&&['SV_AUTH_REJECTED','SV_AUTH_TOKEN_EXPIRED'].includes(data?.code)){attempted=false;continue;}
      if(capability&&[404,405].includes(response.status))return {response,data:null};
      return {response,data};
     }
    },check);check();
    if(capability&&path==='/operaciones/ot/eliminar/preparar'&&response.status===404)throw fail('SV_OT_DELETE_PREPARE_ROUTE_MISSING','La preparación protegida no está disponible en este servidor.',404);
    if(capability&&[404,405].includes(response.status))return {payments:{enabled:false,version:1},adminExpense:{enabled:false,version:1}};
    if(!response.ok||!data||data.ok!==true||!capability&&data.committed!==true){
     const correction=path==='/operaciones/ot/corregir-producto-instalado',error=fail(data?.code||(correction&&response.status===404?'SV_OT_INSTALLED_PRODUCT_UNAVAILABLE':'SV_LABOR_COMMIT_UNCONFIRMED'),data?.mensaje||data?.message||'No se pudo confirmar la operación. Revisá su estado antes de reintentar.',response.status||503);
     if(path==='/cobranzas/operacion'&&body.kind==='anular'&&response.status===409&&
      data?.ok===false&&data.code==='SV_PAYMENT_ALREADY_ANNULLED'&&!Object.hasOwn(data,'committed'))onAnnulConflict?.(error);
     if(correction){error.svOTProductCorrection=true;const denied=['SV_OT_INSTALLED_PRODUCT_REVIEW','SV_OT_INSTALLED_PRODUCT_QUOTE','SV_OT_PRODUCT_QUOTE_UNAVAILABLE','SV_OT_MATERIAL_CORRECTION_STOCK','SV_OT_MATERIAL_REVIEW','SV_OT_INSTALLED_PRODUCT_CONFLICT'];
      if(error.code!=='SV_LABOR_COMMIT_UNCONFIRMED'&&data?.committed!==true&&(response.status===404||response.status===409&&denied.includes(error.code)||response.status===503&&error.code==='SV_OT_INSTALLED_PRODUCT_DISABLED'))error.svOTProductCorrectionRejected=true;
     }throw error;
    }
    return data;
   }catch(error){if(error&&typeof error==='object')error.svLaborAttempted=attempted;throw error;}
  }
  async function flags(session,feature){
   if(feature==='orderDelete'&&root.SISVENTAS_FUNCTIONS?.comprasRevisadas){const data=await request('/laboral/capacidades',{},session,{capability:true,orderDelete:true});if(data?.orderDelete?.version!==1||typeof data.orderDelete.enabled!=='boolean')throw fail('SV_FINANCIAL_CAPABILITIES','No se pudo comprobar la eliminación protegida.',503);session.check();return {orderDelete:data.orderDelete};}
   const strict=feature==='payments'&&root.SISVENTAS_FUNCTIONS?.paymentReceiptViewVersion!==undefined;
   const service=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;
   const unavailable=()=>fail('SV_FINANCIAL_CAPABILITIES','No se pudo verificar el guardado seguro de cobros. Actualizá la aplicación antes de continuar.',503);
   if(strict){
    const check=session.check;
    session.check=()=>{
     check();
     if(root.SISVENTAS_FUNCTIONS?.paymentReceiptViewVersion!==1||service!==root.SISVENTAS_FUNCTIONS?.cotizadorProveedor)throw unavailable();
    };
    session.check();
    // No inferir una capacidad ante una respuesta vacía. Se exige al aplicar el lote.
    if(root.SISVENTAS_FUNCTIONS.paymentReceiptInline===true){session.paymentInline=true;return;}
    // Un doble clic comparte la consulta en curso, nunca una capacidad de otro cobro.
    if(paymentCheck&&paymentCheck.service===service&&same(paymentCheck.session,session))return paymentCheck.promise;
   }else if(capabilities&&same(capabilities.session,session))return capabilities.promise;
   const state={session,service,promise:null};
   state.promise=request('/laboral/capacidades',{},session,{capability:true}).then(data=>{
    if(strict&&(data.payments?.enabled!==true||data.payments.recoveryVersion!==1))throw unavailable();
    for(const key of ['payments','adminExpense'])if(!data[key]||typeof data[key].enabled!=='boolean'||data[key].version!==1)throw fail('SV_FINANCIAL_CAPABILITIES','No se pudo comprobar la versión del guardado seguro.',503);
    for(const key of ['saleDelete','orderDelete','otCreate'])if(data[key]!==undefined&&(!data[key]||typeof data[key].enabled!=='boolean'||data[key].version!==1))throw fail('SV_FINANCIAL_CAPABILITIES','No se pudo comprobar la operación protegida.',503);
    if(data.payments.recoveryVersion!==undefined&&data.payments.recoveryVersion!==1)throw fail('SV_FINANCIAL_CAPABILITIES','Verificá la versión de cobros.',503);
    session.check();return {payments:{enabled:data.payments.enabled,version:1,recoveryVersion:data.payments.recoveryVersion},adminExpense:{enabled:data.adminExpense.enabled,version:1},saleDelete:{enabled:data.saleDelete?.enabled===true,version:1},orderDelete:{enabled:data.orderDelete?.enabled===true,version:1},otDelete:otDeleteCapability(data.otDelete),otCreate:{enabled:data.otCreate?.enabled===true,version:1}};
   }).catch(error=>{if(capabilities===state)capabilities=null;if(error&&typeof error==='object')error.svLaborAttempted=false;throw error;});
   if(strict){
    paymentCheck=state;
    state.promise=state.promise.finally(()=>{if(paymentCheck===state)paymentCheck=null;});
   }else capabilities=state;
   return state.promise;
  }
  function uuid(){
   if(typeof root.crypto?.randomUUID==='function')return root.crypto.randomUUID();
   if(typeof root.crypto?.getRandomValues!=='function')throw fail('SV_LABOR_CRYPTO','No se pudo identificar el guardado.',400);
   const bytes=root.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
   const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
  }
  async function hash(value){
   if(!root.crypto?.subtle)throw fail('SV_LABOR_CRYPTO','No se pudo verificar el guardado.',400);
   const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value)));
   return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  }
  async function command(feature,key,payload,reference,path,project,requiredVersion){
   const session=capture(),signature=canonical(payload);
   const previous=reference&&typeof reference==='object'?rememberedAttempt(reference):null;
   let attempt=previous||pending.get(key);
   if(attempt){
    attempt.session.check();
    if(!same(attempt.session,session)||attempt.signature!==signature)throw fail('SV_PAYMENT_ATTEMPT_CHANGED','Hay un intento anterior de guardado. Confirmalo antes de cambiar sus datos.',409);
    if(attempt.promise)return attempt.promise;
    if(attempt.paymentResolved)throw fail('SV_PAYMENT_ALREADY_CONFIRMED','El movimiento ya se guardó. Consultá el saldo actualizado.',409);
   }
   let paymentView=attempt?.paymentView;
   if(feature==='payments'&&root.SVLaborWriteRecovery?.paymentViewPending?.())
    throw fail('SV_LABOR_PENDING_OPERATION','Consultá el cobro pendiente antes de continuar.',409);
   if(feature===null){if(path!=='/operaciones/ot/corregir-producto-instalado')throw fail('SV_FINANCIAL_SERVICE','La operación no es válida.',400);session.check();}
   else{const available=feature==='otDelete'&&requiredVersion===2
     ? {otDelete:await freshOTDeleteCapability(session)}
     : await flags(session,feature);session.check();
    const inline=feature==='payments'&&session.paymentInline===true;
    if(feature==='payments'&&(inline||available.payments.recoveryVersion===1)){
     if(typeof root.SVLaborWriteRecovery?.paymentViewPending!=='function')throw fail('SV_LABOR_RECOVERY','Recargá para guardar el cobro.',409);
     paymentView=payload.kind;
    }
    if(!inline&&(!available[feature].enabled||(requiredVersion!==undefined&&available[feature].version!==requiredVersion))){if(requiredVersion===undefined&&['saleDelete','orderDelete','otDelete','otCreate'].includes(feature)&&capabilities&&same(capabilities.session,session))capabilities=null;return null;}}
   // Otro clic pudo completar la consulta de capacidades mientras esperábamos.
   attempt=attempt||(reference&&typeof reference==='object'?rememberedAttempt(reference):null)||pending.get(key);
   if(attempt){attempt.session.check();if(!same(attempt.session,session)||attempt.signature!==signature)throw fail('SV_PAYMENT_ATTEMPT_CHANGED','Hay un intento anterior de guardado. Confirmalo antes de cambiar sus datos.',409);if(attempt.promise)return attempt.promise;}
   const recovery=root.SVLaborWriteRecovery;
   if(typeof recovery?.execute!=='function'||typeof recovery?.assertAvailable!=='function')throw fail('SV_LABOR_RECOVERY','Recargá la aplicación para guardar con confirmación segura.',400);
   if(!attempt){
    recovery.assertAvailable();const body={id:uuid(),...clone(payload)};
    attempt={session,signature,body,path,promise:null,paymentView};
    pending.set(key,attempt);if(reference&&typeof reference==='object')rememberedStore(reference,attempt);
   }
   const active=attempt;
   // Un mismo objeto/clave comparte también la preparación de hash; no puede
   // producir un segundo envío por un doble clic durante ese await.
   active.promise=(async()=>{
    const digest=await hash(active.body);active.session.check();
    let annulConflict;
    const send=()=>{
     const first=feature==='payments'&&active.body.kind==='anular'&&!active.annulSent;
     if(first)active.annulSent=true;
     // El diario, el digest y la consulta de acuse siguen ligados al comando interior.
     const wire=active.session.paymentInline?{paymentReceiptViewVersion:1,command:active.body}:active.body;
     return request(active.path,wire,active.session,first?{onAnnulConflict:error=>{annulConflict=error;}}:{}).then(data=>{project(data);return data;});
    };
    if(feature==='payments'&&active.body.kind==='anular')send.isAnnulConflict=error=>!!error&&error===annulConflict;
    let data=await recovery.execute({uid:active.session.uid,id:active.body.id,digest,...(active.paymentView?{paymentView:active.paymentView,paymentCount:active.body.opciones?.solicitudes?.length??1}:{})},send,active.session.check);
    if(active.paymentView&&data?.recovered===true)throw fail('SV_LABOR_PENDING_OPERATION','Revisá el cobro confirmado antes de continuar.',409);
    // En la vía anterior una confirmación manual retoma
    // exactamente el mismo comando para hidratar sus registros autorizados.
    while(data?.recovered===true){active.session.check();data=await recovery.execute({uid:active.session.uid,id:active.body.id,digest},send,active.session.check);}
    active.session.check();const confirmed=project(data);
    if(active.paymentView)active.paymentResolved=true;
    // Una falla de presentación no cambia el resultado del comando.
    if(feature==='payments'){
     try{root._svVentaPaymentHistoryReader?.paymentConfirmed?.(confirmed);}catch(_){}
    }
    try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:commercial-write-confirmed'));}catch(_){}return confirmed;
   })();
   try{return await active.promise;}catch(error){
    // Una consulta explícita puede confirmar que nunca hubo commit. En ese
    // caso un reintento nuevo necesita otro ID, no el tombstone ya rechazado.
    // Recovery mantiene pendiente lo incierto. Sus rechazos terminales son
    // definitivos, salvo el retiro de contexto u otra operación ya pendiente.
    if(!['SV_LABOR_SESSION','SV_LABOR_PREVIEW','SV_LABOR_PENDING_OPERATION','SV_PAYMENT_ATTEMPT_CHANGED'].includes(error?.code)){
     if(error&&typeof error==='object')error.svFinancialRejected=true;
     if(reference&&typeof reference==='object'&&remembered.get(reference)===active)remembered.delete(reference);
    }
    throw error;
   }finally{active.promise=null;if(pending.get(key)===active)pending.delete(key);}
  }
  function rememberedAttempt(reference){return remembered.get(reference);}
  function rememberedStore(reference,attempt){remembered.set(reference,attempt);}
  function rows(data){if(!Array.isArray(data?.resultados)||!data.resultados.length||data.resultados.some(x=>!x?.pago||!x?.venta))throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibieron los registros confirmados del cobro.',503),{svLaborAttempted:true});return data.resultados;}
  function register(opciones){return command('payments','register:'+String(opciones?.grupoPago||''),{kind:'registrar',opciones},opciones,'/cobranzas/operacion',rows);}
  function annul(pagoKey,ventaKey,options={}){return command('payments','annul:'+String(pagoKey),{kind:'anular',pagoKey,ventaKey,motivo:String(options.motivo||''),fecha:String(options.fecha||'')},options,'/cobranzas/operacion',rows);}
  function createExpense(datos,foto,projection='expense-only'){
   const payload={projection,datos,...(foto!=null?{foto}:{})};
   return command('adminExpense','expense:'+canonical(datos),payload,datos,'/laboral/gastos/crear-administrativo',data=>{if(typeof data?.key!=='string'||!data.key)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la clave confirmada del gasto.',503),{svLaborAttempted:true});return {key:data.key};});
  }
  root.document?.addEventListener?.('sisventas:session-ended',()=>{paymentCheck=null;capabilities=null;pending.clear();remembered=new WeakMap();});
  async function editExpense(key,vista,datos,foto){const payload={key,expectedHash:await hash(root._gastoBaseEdicion(vista)),datos,...(foto?{foto}:{})};return command('adminExpense','edit-expense:'+key,payload,datos,'/laboral/gastos/editar-administrativo',data=>{if(data?.key!==key)throw fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación del gasto.',503);return {key};});}
  async function previewSaleDeletion(reference){
   const session=capture(),original=clone(reference),ventaKey=original?.fbKey;
   if(!ventaKey||original._svListSummary||original._svPagedSummary)throw fail('SV_SALE_DELETE_SOURCE','Abrí la venta original.');
   delete original.fbKey;
   const expectedHash=await hash(original);session.check();
   const {impact,withdrawal}=await request('/comerciales/ventas/eliminacion/impacto',{ventaKey,expectedHash},session,{capability:true});
   session.check();
   if(!impact||impact.ventaKey!==ventaKey||impact.expectedHash!==expectedHash||!Number.isFinite(impact.total)||impact.total!==original.total||
    !['pagos','ordenes','presupuestos','agenda'].every(k=>Number.isSafeInteger(impact[k])&&impact[k]>=0))throw fail('SV_SALE_DELETE_SOURCE','No se pudo verificar el impacto de esta venta.');
   const view={ventaKey,expectedHash,total:impact.total,pagos:impact.pagos,ordenes:impact.ordenes,presupuestos:impact.presupuestos,agenda:impact.agenda};
   if(!withdrawal)return Object.freeze(view);
   if(withdrawal.version!==1||withdrawal.ventaKey!==ventaKey||withdrawal.expectedHash!==expectedHash||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(withdrawal.id)||
      view.pagos||view.ordenes||view.presupuestos||view.agenda)throw fail('SV_SALE_CUSTODY','No se pudo comprobar el respaldo.');
   const body={id:withdrawal.id,ventaKey,expectedHash},digest=await hash(body);
   const base=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor,recovery=root.SVLaborWriteRecovery;
   let used=false;
   session.check();
   if(!base||typeof recovery?.execute!=='function'||typeof recovery.assertAvailable!=='function')return Object.freeze(view);
   recovery.assertAvailable();
   view.withdraw=async valid=>{
    function check(){
     session.check();
     if(base!==root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||recovery!==root.SVLaborWriteRecovery||
       !root.tienePermiso?.('ventas.eliminar'))throw fail('SV_LABOR_SESSION','Cambió el acceso al retiro.');
    }
    const before=()=>{check();if(!valid())throw fail('SV_LABOR_SESSION','Cambió la selección de venta.');};
    before();
    if(used)throw fail('SV_LABOR_PENDING_OPERATION','Volvé a consultar la venta.');
    used=true;
    const confirmed=data=>data?.committed===true&&data.status==='committed'&&data.operationId===body.id&&data.ventaKey===ventaKey;
    let result=await recovery.execute({uid:session.uid,id:body.id,digest},async()=>{
     before();
     const data=await request('/comerciales/ventas/retiro/confirmar',body,{check:before});
     if(!confirmed(data))throw fail('SV_LABOR_COMMIT_UNCONFIRMED','Consultá el retiro de la venta.',503);
     return data;
    },check);
    check();
    if(result?.recovered===true){
     result=await request('/comerciales/ventas/retiro/verificar',{id:body.id,digest},session,{capability:true});
     check();
    }
    if(!confirmed(result))throw fail('SV_LABOR_COMMIT_UNCONFIRMED','Verificá el respaldo del retiro. No repitas la operación.',503);
    try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:commercial-write-confirmed'));}catch(_){}
    return {ventaKey};
   };
   return Object.freeze(view);
  }
  async function deleteSale(ventaKey,reference,{undoUnperformedDelivery=false}={}){const session=capture();if(!reference||reference.fbKey!==ventaKey||reference._svListSummary||reference._svPagedSummary)throw fail('SV_SALE_DELETE_SOURCE','Volvé a abrir la venta original antes de eliminarla.',409);const original=clone(reference);delete original.fbKey;const expectedHash=await hash(original);session.check();return command('saleDelete','delete-sale:'+String(ventaKey),{ventaKey,expectedHash,...(undoUnperformedDelivery===true?{undoUnperformedDelivery:true}:{})},reference,'/comerciales/ventas/eliminar',data=>{if(data?.ventaKey!==ventaKey)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la venta eliminada.',503),{svLaborAttempted:true});return {ventaKey};});}
  async function claimRemoval(claim,reference,preserve,mode){
   const session=capture();
   if(!claim||typeof claim.fbKey!=='string'||!claim.fbKey||claim._svListSummary||claim._svPagedSummary)throw fail('SV_CLAIM_DELETE_SOURCE','Volvé a abrir el reclamo original antes de continuar.',409);
   const original=clone(claim);delete original.fbKey;
   const expectedHash=await hash(original);session.check();
   const action=mode||(preserve?'close-unresolved':'delete-claim');
   const body={reclamoKey:claim.fbKey,expectedHash,...(mode||preserve?{mode:action}:{})};
   return command('saleDelete',action+':'+claim.fbKey,body,reference,'/comerciales/reclamos/eliminar',data=>{
    if(data?.reclamoKey!==claim.fbKey||data.committed!==true||(data.ventaKey!==null&&typeof data.ventaKey!=='string')||
       (preserve?data.closedUnresolved!==true:data.closedUnresolved===true)){
     throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la operación del reclamo.',503),{svLaborAttempted:true});
    }
    return {reclamoKey:claim.fbKey,ventaKey:data.ventaKey,...(preserve?{closedUnresolved:true}:{})};
   });
  }
  function deleteClaim(claim,reference=claim){return claimRemoval(claim,reference,false);}
  function closeKeepingOT(claim,reference=claim){return claimRemoval(claim,reference,true,'close-keep-ot');}
  function deleteSupportClaim(claim,reference=claim){return claimRemoval(claim,reference,false,'delete-support');}
  function closeUnresolvedClaim(claim,reference=claim){return claimRemoval(claim,reference,true);}

  async function detachClaimChild(claim, target, kind){
   const session=capture();
   if(!['ot','sale'].includes(kind)||!claim?.fbKey||!target?.fbKey||
      [claim,target].some(record=>record._svListSummary||record._svPagedSummary)){
    throw fail('SV_CLAIM_DELETE_SOURCE','Volvé a abrir el registro original antes de eliminarlo.',409);
   }
   const claimOriginal=clone(claim),targetOriginal=clone(target);
   delete claimOriginal.fbKey;delete targetOriginal.fbKey;
   const [expectedHash,targetHash]=await Promise.all([hash(claimOriginal),hash(targetOriginal)]);
   session.check();
   const mode='detach-'+kind;
   return command('saleDelete',mode+':'+target.fbKey,{mode,reclamoKey:claim.fbKey,expectedHash,targetKey:target.fbKey,targetHash},target,'/comerciales/reclamos/eliminar',data=>{
    if(data?.reclamoKey!==claim.fbKey||data?.targetKey!==target.fbKey||data?.detachedKind!==kind){
     throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación del retiro del vínculo.',503),{svLaborAttempted:true});
    }
    return {reclamoKey:claim.fbKey,targetKey:target.fbKey,detachedKind:kind};
   });
  }
  async function deleteOrder(order,reference=order){const session=capture();if(!order||typeof order.fbKey!=='string'||!order.fbKey||order._svListSummary||order._svPagedSummary)throw fail('SV_PURCHASE_DELETE_SOURCE','Volvé a abrir la orden original antes de eliminarla.',409);const original=clone(order);delete original.fbKey;const expectedHash=await hash(original);session.check();return command('orderDelete','delete-order:'+order.fbKey,{orderKey:order.fbKey,expectedHash},reference,'/compras/ordenes/eliminar',data=>{if(data?.orderKey!==order.fbKey)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la orden eliminada.',503),{svLaborAttempted:true});return {orderKey:order.fbKey};});}
  const preparedOTDeletes=new WeakMap();
  function otDeleteCapability(value){
   if(value===undefined)return {version:1,enabled:false};
   if(value?.version===1&&typeof value.enabled==='boolean')return {version:1,enabled:value.enabled};
   if(value?.version===2&&typeof value.enabled==='boolean'){
    if(!value.enabled||['prepare','unlinkPaidSale','heldStockReversal','installedConsumptionPreserved'].every(key=>value[key]===true))return {version:2,enabled:value.enabled};
   }
   throw fail('SV_FINANCIAL_CAPABILITIES','No se pudo comprobar la eliminación protegida de OT.',503);
  }
  async function freshOTDeleteCapability(session,signal){
   const data=await request('/laboral/capacidades',{},session,{capability:true,signal});
   return otDeleteCapability(Object.hasOwn(data,'otDeletePrepared')?data.otDeletePrepared:data.otDelete);
  }
  async function prepareOTDelete(otKey,{signal}={}){
   const session=capture(),unavailable=()=>fail('SV_OT_DELETE_STOCK_NOT_READY','La eliminación de OT todavía no está disponible.',503);
   let data;
   try{data=await request('/operaciones/ot/eliminar/preparar',{otKey},session,{capability:true,signal});}
   catch(error){
    if(error?.code!=='SV_OT_DELETE_PREPARE_ROUTE_MISSING'||error.httpStatus!==404)throw error;
    const capability=await freshOTDeleteCapability(session,signal);
    if(capability.version!==1||capability.enabled!==true)throw unavailable();
    session.check();return {version:1};
   }
   if(data?.version===2&&data.mode==='legacy-claim'&&data.readyForConfirmation===false&&data.ot?.key===otKey&&data.legacy?.kind==='claim-detach'&&data.legacy.otKey===otKey)return {version:2,mode:'legacy-claim'};
   const reference=value=>value&&typeof value.key==='string'&&value.key.length>0&&typeof value.label==='string'&&value.label.length>0;
   const quantities=row=>row&&typeof row.rowKey==='string'&&typeof row.productKey==='string'&&['held','installed','received'].every(key=>Number.isFinite(row[key])&&row[key]>=0);
   if(data?.version!==2||!['standalone','linked','duplicate-keeper'].includes(data.mode)||data.readyForConfirmation!==true||!reference(data.ot)||data.ot.key!==otKey||
      !(data.mode==='standalone'?data.sale===null:reference(data.sale))||
      !/^[a-f0-9]{64}$/.test(data.expectedHash)||data.stock?.returnsHeld!==true||data.stock.preservesInstalled!==true||
      !Array.isArray(data.stock.rows)||!data.stock.rows.every(quantities)||data.budget?.withinBudget!==true||
      data.budget.transport!=='scoped-admin-sdk'||data.budget.authContextMaxBytes!==60000||data.budget.updateMaxBytes!==8388608||
      !Number.isSafeInteger(data.budget.authContextUpperBound)||data.budget.authContextUpperBound<0||
      data.budget.authContextUpperBound>data.budget.authContextMaxBytes)throw unavailable();
   session.check();
   const duplicate=data.mode==='duplicate-keeper',keeper=data.keeper,relink=data.relink;
   if(duplicate&&(!reference(keeper)||keeper.key===otKey||!/^[a-f0-9]{64}$/.test(keeper.expectedHash)||
      relink?.kind!=='preserve-existing-keeper'||relink.removeKey!==otKey||relink.keepKey!==keeper.key||
      relink.expectedRemoveHash!==data.expectedHash||relink.expectedKeepHash!==keeper.expectedHash))throw unavailable();
   const preview=Object.freeze({version:2,mode:data.mode,otLabel:data.ot.label,saleLabel:data.sale?.label||null,
    keeperLabel:duplicate?keeper.label:null,...(data.stock.rows.some(row=>row.received>0)?{preservesReturned:true}:{}),returnsStock:data.stock.rows.some(row=>row.held>0),preservesInstalled:data.stock.rows.some(row=>row.installed>0)});
   preparedOTDeletes.set(preview,{session,otKey,expectedHash:data.expectedHash,saleKey:data.sale?.key,keeper:duplicate?keeper:null});
   return preview;
  }
  function submitOTDelete(otKey,expectedHash,reference,requiredVersion){
   return command('otDelete','delete-ot:'+otKey,{otKey,expectedHash},reference,'/operaciones/ot/eliminar',data=>{if(data?.otKey!==otKey)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la OT eliminada.',503),{svLaborAttempted:true});return {otKey};},requiredVersion);
  }
  async function deletePreparedOT(preview){
   const prepared=preparedOTDeletes.get(preview);
   if(!prepared)throw fail('SV_OT_DELETE_SOURCE','Volvé a preparar la eliminación de esta OT.',409);
   prepared.session.check();
   if(prepared.keeper&&!prepared.relinked){
    const keeper=prepared.keeper,result=await submitOTRelink({removeKey:prepared.otKey,keepKey:keeper.key,expectedRemoveHash:prepared.expectedHash,expectedKeepHash:keeper.expectedHash},preview,2,prepared.saleKey);
    if(!result)return null;
    prepared.relinked=true;
   }
   prepared.session.check();
   return submitOTDelete(prepared.otKey,prepared.expectedHash,preview,2);
  }
  async function deleteOT(ot,reference=ot){const session=capture();if(!ot||typeof ot.fbKey!=='string'||!ot.fbKey||ot._svListSummary||ot._svPagedSummary)throw fail('SV_OT_DELETE_SOURCE','Volvé a abrir la OT original antes de eliminarla.',409);const original=clone(ot);delete original.fbKey;const expectedHash=await hash(original);session.check();return submitOTDelete(ot.fbKey,expectedHash,reference);}
  async function canDeleteOT(){const session=capture(),state=await request('/operaciones/ot/disponible',{},session,{capability:true});session.check();return state?.version===1&&state.enabled===true;}
  async function relinkDuplicateOT(remove,keep){
   const session=capture();if(!remove?.fbKey||!keep?.fbKey||remove.fbKey===keep.fbKey||[remove,keep].some(r=>r._svListSummary||r._svPagedSummary))throw fail('SV_OT_DUPLICATE_SOURCE','Volvé a abrir las órdenes originales antes de corregir el vínculo.',409);
   const original=row=>{const copy=clone(row);delete copy.fbKey;return copy;},expectedRemoveHash=await hash(original(remove)),expectedKeepHash=await hash(original(keep));
   session.check();return submitOTRelink({removeKey:remove.fbKey,keepKey:keep.fbKey,expectedRemoveHash,expectedKeepHash},remove);
  }
  async function submitOTRelink(payload,reference,requiredVersion,saleKey){
   const {removeKey,keepKey}=payload,path='/operaciones/ot/conservar-vinculo';let confirmedAttempt;
   const result=await command('otDelete','relink-ot:'+removeKey+':'+keepKey,payload,reference,path,data=>{if(data.removeKey!==removeKey||data.keepKey!==keepKey||typeof data.saleKey!=='string'||saleKey!==undefined&&data.saleKey!==saleKey)throw fail('SV_LABOR_COMMIT_UNCONFIRMED','No se confirmó la orden que se debe conservar.',503);confirmedAttempt=rememberedAttempt(reference);return {removeKey,keepKey,saleKey:data.saleKey};},requiredVersion);
   // Release only this confirmed relink. A subsequent delete has a different
   // payload/receipt; uncertain relinks and another operation remain owned.
   if(result&&confirmedAttempt?.path===path&&rememberedAttempt(reference)===confirmedAttempt)remembered.delete(reference);
   return result;
  }
  async function createOTFromSale(sale,reference=sale){if(!sale||typeof sale.fbKey!=='string'||!sale.fbKey)throw fail('SV_OT_CREATE_SOURCE','Volvé a abrir la venta antes de crear su OT.',409);const result=await command('otCreate','create-ot-sale:'+sale.fbKey,{saleKey:sale.fbKey},reference,'/operaciones/ot/crear-desde-venta',data=>{if(typeof data?.key!=='string'||!data.key||!data.record||data.record.fbKey!==data.key||typeof data.created!=='boolean')throw fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la OT confirmada. Revisá la venta antes de reintentar.',503);return {key:data.key,id:data.record.id,record:data.record,created:data.created};});if(!result)throw fail('SV_OT_CREATE_UNAVAILABLE','La creación de OT todavía no está disponible. Recargá la aplicación.',503);if(reference&&typeof reference==='object')remembered.delete(reference);return result;}
  async function correctOTProduct({ot,sale,product,rowIndex,quantity,expectedUnitPrice,reference}={}){
   const session=capture(),validKey=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
   const allowed=()=>session.role==='admin'&&typeof root.tienePermiso==='function'&&root.tienePermiso('ot.corregirMateriales')===true&&root.tienePermiso('ventas.editar')===true&&typeof root.permisoModulo==='function'&&root.permisoModulo('ordentrabajo')===true&&root.permisoModulo('venta')===true;
   if(!allowed())throw fail('SV_OT_CORRECTION_FORBIDDEN','No tenés permiso para corregir productos de la OT.',403);
   if(!validKey(ot?.fbKey)||!validKey(sale?.fbKey)||ot.ventaFbKey!==sale.fbKey||!Number.isSafeInteger(rowIndex)||rowIndex<0||!Array.isArray(ot.materiales)||!ot.materiales[rowIndex]||typeof quantity!=='number'||!Number.isFinite(quantity)||quantity<=0||[ot,sale].some(row=>row._svListSummary||row._svPagedSummary||row._svPagedCollectionRecord))throw fail('SV_OT_CORRECTION_SOURCE','Volvé a abrir la OT y su venta original antes de corregir.',409);
   const productKey=product?.fbKey,originalProductKey=reference?.originalProductKey||ot.materiales[rowIndex].productoKey;
   if(!validKey(productKey)||!validKey(originalProductKey))throw fail('SV_OT_CORRECTION_PRODUCT','Elegí un producto registrado para la corrección.',400);
   const raw=row=>{const out=clone(row);delete out.fbKey;return out;};
   const [expectedOTHash,expectedSaleHash]=await Promise.all([hash(raw(ot)),hash(raw(sale))]);session.check();
   const payload={otKey:ot.fbKey,rowIndex,expectedOTHash,expectedSaleHash,productKey,quantity};
   if(productKey!==originalProductKey){
    if(typeof expectedUnitPrice!=='number'||!Number.isFinite(expectedUnitPrice)||expectedUnitPrice<0||typeof root.fbGet!=='function'||typeof root.fbRef!=='function')throw fail('SV_OT_CORRECTION_PRICE','No se pudo comprobar el precio del producto seleccionado.',409);
    const snapshot=await root.fbGet(root.fbRef(root.fbDB,'sisventas/productos/'+productKey));session.check();const fresh=snapshot.val();
    if(!fresh||fresh._svListSummary||fresh._svPagedSummary)throw fail('SV_OT_CORRECTION_PRODUCT','El producto ya no está disponible. Volvé a elegirlo.',409);
    payload.expectedProductHash=await hash(raw(fresh));payload.expectedUnitPrice=expectedUnitPrice;
   }
   session.check();if(!allowed())throw fail('SV_OT_CORRECTION_FORBIDDEN','Los permisos cambiaron. Volvé a abrir la corrección.',403);
   const owner=reference||ot,result=await command(null,'correct-ot-product:'+ot.fbKey+':'+rowIndex,payload,owner,'/operaciones/ot/corregir-producto-instalado',data=>{
    if(data?.committed!==true||data.otKey!==ot.fbKey||data.ventaKey!==sale.fbKey||data.rowIndex!==rowIndex||data.operationId!==rememberedAttempt(owner)?.body?.id)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la corrección. Consultá su estado antes de reintentar.',503),{svLaborAttempted:true});
    return {ok:true,committed:true,operationId:data.operationId,otKey:data.otKey,ventaKey:data.ventaKey,rowIndex:data.rowIndex};
   });
   if(owner&&typeof owner==='object')remembered.delete(owner);return result;
  }
  function prepareSaleDeletion(){return command('saleDelete','prepare-sale-deletion',{},null,'/comerciales/ventas/eliminacion/preparar',data=>{if(data?.prepared!==true)throw fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de los vínculos.',503);return {prepared:true};});}
  async function cancelOrder(order,reference=order){const session=capture();if(!order||typeof order.fbKey!=='string'||!order.fbKey||order._svListSummary||order._svPagedSummary)throw fail('SV_PURCHASE_DELETE_SOURCE','Volvé a abrir la orden original antes de anularla.',409);const original=clone(order);delete original.fbKey;const expectedHash=await hash(original);session.check();return command('orderDelete','cancel-order:'+order.fbKey,{orderKey:order.fbKey,expectedHash,operation:'cancel'},reference,'/compras/ordenes/anular',data=>{if(data?.orderKey!==order.fbKey||data?.cancelled!==true)throw Object.assign(fail('SV_LABOR_COMMIT_UNCONFIRMED','No se recibió la confirmación de la anulación.',503),{svLaborAttempted:true});return {orderKey:data.orderKey,cancelled:true};});}
  return {paymentReceiptViewVersion:1,previewSaleDeletion,register,annul,createExpense,editExpense,deleteSale,deleteClaim,closeKeepingOT,deleteSupportClaim,closeUnresolvedClaim,detachClaimChild,deleteOrder,cancelOrder,deleteOT,canDeleteOT,prepareOTDelete,deletePreparedOT,relinkDuplicateOT,createOTFromSale,correctOTProduct,prepareSaleDeletion};
 };
});
