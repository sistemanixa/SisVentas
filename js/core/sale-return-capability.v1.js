(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVSaleReturnCapability=api;})(typeof window==='object'?window:globalThis,function(){'use strict';
 const PURPOSE='sale-return-to-budget';
 function fail(message,code='SV_SALE_RETURN_UPDATE_REQUIRED'){return Object.assign(Error(message),{code});}
 function validate(payload){
  const capability=payload?.saleReturn;
  if(payload?.ok!==true||typeof payload.revision!=='string'||!payload.revision||payload.revision==='local'||capability?.version!==1||capability.enabled!==true||capability.purpose!==PURPOSE||capability.coordinated!==true||capability.rules?.version!==1||capability.rules.verified!==true||typeof capability.rules.digest!=='string'||!/^[a-f0-9]{64}$/.test(capability.rules.digest))throw fail('Volver a presupuesto requiere completar la actualización del servidor y sus reglas. La venta se conserva.');
  return Object.freeze({purpose:PURPOSE,revision:payload.revision,rulesDigest:capability.rules.digest,originalBudget:capability.originalBudget===true,conversionCycle:capability.conversionCycle===1});
 }
 async function check({request,capture,isCurrent}){
  if(typeof request!=='function'||typeof capture!=='function'||typeof isCurrent!=='function')throw fail('No está disponible la comprobación de compatibilidad.');
  const context=capture();
  if(!isCurrent(context))throw fail('La sesión cambió.','SV_SALE_RETURN_SESSION');
  const response=await request();
  if(!isCurrent(context))throw fail('La sesión cambió.','SV_SALE_RETURN_SESSION');
  if(!response?.ok)throw fail('No se pudo comprobar la actualización para volver a presupuesto. La venta se conserva.','SV_SALE_RETURN_CAPABILITY_UNAVAILABLE');
  const payload=await response.json();
  if(!isCurrent(context))throw fail('La sesión cambió.','SV_SALE_RETURN_SESSION');
  return validate(payload);
 }
 // El contrato V3 reabría en enviado. Sólo reconocerlo por el par de eventos
 // originales de esa conversión, nunca por la mera ausencia de estado.
 function legacyConversion(sale,budget,saleKey,budgetKey){
  if(!sale||!budget||!sale.id||!budget.id||budget.estado!=='convertido'||
     !Number.isSafeInteger(sale.convertidaEn)||sale.convertidaEn<=0||!sale.convertidaPorUid||
     sale.presupuestoFbKey!==budgetKey||sale.presupuestoId!==budget.id||sale.pptoOrigen!==budget.id||
     saleKey!=='ppto_'+budgetKey.replace(/[^A-Za-z0-9_-]/g,'_')||
     budget.ventaFbKey!==saleKey||budget.ventaGeneradaFbKey!==saleKey||
     budget.ventaId!==sale.id||budget.ventaGeneradaId!==sale.id)return false;
  const events=record=>Object.values(record.audit||{}).filter(row=>
   row?.tipo==='conversion_presupuesto_venta'&&(row.ts===sale.convertidaEn||row.ventaId===sale.id));
  const left=events(sale),right=events(budget);
  if(left.length!==1||right.length!==1)return false;
  const event=left[0],mirror=right[0];
  if([sale,budget,event,mirror].some(row=>['conversionId','retornoId','estadoPresupuestoAnterior','camposConversion'].some(key=>Object.hasOwn(row,key))))return false;
  return event.ts===sale.convertidaEn&&Date.parse(event.fecha)===event.ts&&
   event.actorUid===sale.convertidaPorUid&&event.ventaId===sale.id&&
   event.presupuestoId===budget.id&&event.presupuestoFbKey===budgetKey&&
   Object.keys(event).length===Object.keys(mirror).length&&
   Object.keys(event).every(key=>Object.hasOwn(mirror,key)&&event[key]===mirror[key]);
 }
 return Object.freeze({PURPOSE,validate,check,legacyConversion});
});
