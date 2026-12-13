(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVV4FinancialConfirmation=api;})(globalThis,function(){
 'use strict';
 const hosts=new WeakMap(),copy=v=>structuredClone(v),fail=(code,message)=>Object.assign(Error(message),{code});
 const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
 function json(v,seen=new Set(),depth=0){if(depth>32||v===undefined||typeof v==='number'&&!Number.isFinite(v)||!['string','boolean','number','object'].includes(typeof v))throw fail('SV_V4_FINANCE_INPUT','Los datos financieros requieren revisión.');if(v&&typeof v==='object'){if(seen.has(v))throw fail('SV_V4_FINANCE_INPUT','El formulario contiene referencias circulares.');seen.add(v);for(const[k,next]of Object.entries(v)){if(next===undefined&&!Array.isArray(v))continue;if(['__proto__','constructor','prototype'].includes(k))throw fail('SV_V4_FINANCE_INPUT','Campo no permitido.');json(next,seen,depth+1);}seen.delete(v);}}
 // These are bindings to existing commands, NOT another operation registry.
 function dispatch(operation,input,commands,bonus,original,canonical){
  const exact=(fields)=>{if(!input||Array.isArray(input)||Object.keys(input).some(k=>!fields.includes(k)))throw fail('SV_V4_FINANCE_INPUT','La confirmación contiene campos no admitidos.');};
  const call=(port,method,args)=>{if(typeof port?.[method]!=='function')throw fail('SV_V4_FINANCE_PORT','Falta el puerto financiero canónico.');return()=>port[method](...args);};
  switch(operation){
   case 'cobranzas.registrar':exact(['opciones']);if(!key(input.opciones?.grupoPago))throw fail('SV_V4_FINANCE_INPUT','Falta el grupo del cobro.');return call(commands,'register',[input.opciones]);
   case 'cobranzas.anular':exact(['pagoKey','ventaKey','options']);if(!key(input.pagoKey)||!key(input.ventaKey))throw fail('SV_V4_FINANCE_INPUT','Falta el cobro original.');return call(commands,'annul',[input.pagoKey,input.ventaKey,input.options||{}]);
   case 'gastos.crear-administrativo':exact(['datos','foto','projection']);return call(commands,'createExpense',[input.datos,input.foto,input.projection||'expense-only']);
   case 'gastos.editar-administrativo':exact(['key','vista','datos','foto']);if(!key(input.key))throw fail('SV_V4_FINANCE_INPUT','Falta el gasto original.');return call(commands,'editExpense',[input.key,input.vista,input.datos,input.foto]);
   case 'gastos.pagar':case 'gastos.reembolsar':case 'empleados.pagar-bonificacion':exact(['cargas','medio','comprobante','loteKey']);return call(bonus,'pay',[input.cargas,input.medio,input.comprobante,input.loteKey,operation==='gastos.pagar'?'expense':operation==='gastos.reembolsar']);
   case 'gastos.corregir-pago':exact(['gasto','pago','token','cambios','accion','motivo']);if(typeof bonus?.adjust!=='function')throw fail('SV_V4_FINANCE_PORT','Falta el puerto financiero canónico.');return()=>{if(canonical(original.gasto)!==canonical(input.gasto))throw fail('SV_PAYMENT_ATTEMPT_CHANGED','El gasto cambió antes de preparar su corrección.');return bonus.adjust(original.gasto,input.pago,input.token,input.cambios,input.accion,input.motivo);};
   default:throw fail('SV_V4_FINANCE_OPERATION','La operación no tiene un puerto financiero implementado.');
  }
 }
 function create({root,commands=root?.SVFinancialCommands,bonus=root?.SVBonusPayments,canonical=root?.SVLaborWrites?.canonical,maxIntents=2048}={}){
  if(!root||typeof canonical!=='function'||!Number.isSafeInteger(maxIntents)||maxIntents<1||maxIntents>8192)throw TypeError('Falta el contexto financiero canónico.');
  let host=hosts.get(root);if(!host){host={commands,bonus,canonical,entries:new Map()};hosts.set(root,host);}else if(host.commands!==commands||host.bonus!==bonus||host.canonical!==canonical)throw fail('SV_V4_FINANCE_HOST','El host financiero cambió; revisá sus intentos antes de reemplazarlo.');
  function capture(){const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole,db=root.fbDB,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0,authority=root.svCapturarContextoOperacion?.();const check=()=>{if(!key(uid)||user?.uid!==uid||root._impersonacionOriginal||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.fbDB!==db||root.currentRole!==role||root.PERMISOS_ROLES?.[role]?.indiceRevision!==revision||(root._svOperacionesSesionEpoch||0)!==epoch||authority&&!authority())throw fail('SV_LABOR_SESSION','La sesión cambió. Consultá el intento antes de repetir.');};check();return{uid,role,revision,epoch,user,db,check};}
  const same=(a,b)=>a.uid===b.uid&&a.user===b.user&&a.db===b.db&&a.role===b.role&&a.revision===b.revision&&a.epoch===b.epoch;
  function confirm(request){
   if(!request||Object.keys(request).sort().join(',')!=='input,intentKey,operation'||!key(request.intentKey)||typeof request.operation!=='string')throw fail('SV_V4_FINANCE_INPUT','Falta identificar la intención del formulario.');
   json(request.input);const actor=capture(),scope=canonical([actor.uid,request.operation,request.intentKey]),signature=canonical(request.input),previous=host.entries.get(scope);
   if(previous){previous.actor.check();if(!same(previous.actor,actor)||previous.signature!==signature)throw fail('SV_PAYMENT_ATTEMPT_CHANGED','La intención ya se confirmó o está pendiente con otros datos.');return previous.promise;}
   if(typeof root.SVLaborWriteRecovery?.execute!=='function'||typeof root.SVLaborWriteRecovery?.assertAvailable!=='function')throw fail('SV_LABOR_RECOVERY','Falta el recuperador canónico.');root.SVLaborWriteRecovery.assertAvailable();
   if(host.entries.size>=maxIntents)throw fail('SV_V4_FINANCE_LIMIT','Cerrá el bloque financiero después de resolver sus intentos.');
   const input=copy(request.input),send=dispatch(request.operation,input,commands,bonus,request.input,canonical),entry={actor,signature,status:'sending',promise:null};host.entries.set(scope,entry);
   // Install the promise before invoking the canonical command: two clicks,
   // two hosts or a synchronous re-entry share the same actual attempt.
   entry.promise=Promise.resolve().then(()=>{actor.check();return send();}).then(result=>{if(result===null||result===undefined||result===false){entry.status='unavailable';throw fail('SV_V4_FINANCE_UNAVAILABLE','La operación no está disponible; no se confirmó.');}entry.status='confirmed';try{actor.check();}catch(cause){throw Object.assign(fail('SV_V4_FINANCE_CONTEXT_RETIRED','El puerto confirmó; volvé a abrir la vista.'),{confirmed:true,cause});}return result;},cause=>{entry.status=cause?.committed===true||cause?.confirmed===true?'confirmed':'review';throw cause;});
   return entry.promise;
  }
  function check(id){capture();if(typeof root.SVLaborWriteRecovery?.check!=='function')throw fail('SV_LABOR_RECOVERY','Falta consultar el intento canónico.');return root.SVLaborWriteRecovery.check(id);}
  function state(){capture();return root.SVLaborWriteRecovery?.restore?.()||null;}
  return Object.freeze({confirm,check,state});
 }
 return Object.freeze({create});
});
