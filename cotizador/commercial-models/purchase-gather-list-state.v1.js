(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseGatherListState=api;})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const plain=v=>v!==null&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
 const fail=message=>Object.assign(Error(message),{code:'SV_PURCHASE_GATHER_REVIEW',statusCode:409});
 function structural(list){
  if(!plain(list)||!['venta','conjunta','stock_paraguay'].includes(list.origen)||!['preparacion','borrador'].includes(list.estado)||list.compraConjuntaId||list.splitBase||list.splitManifest||list.desagrupada||list.stockExistenteReservado||list.compraConfirmacion||list.exteriorCanceladoEn||list.preparacionExteriorEliminada||Object.keys(list.ordenesIds||{}).length||['recepcionPendiente','cancelacionPendiente','generacionPendiente','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo'].some(k=>list[k])||list.simuladorParaguay?.exteriorAppliedAt!=null)throw fail('La preparación ya no admite nuevos orígenes.');
 }
 function validBudget(budget){if(!plain(budget)||budget.eliminado||budget.anulado||budget.anulada||['anulado','anulada','cancelado','cancelada','rechazado','convertido'].includes(String(budget.estado||'').trim().toLowerCase())||['ventaId','ventaFbKey','ventaGeneradaId','ventaGeneradaFbKey'].some(k=>budget[k])||!Array.isArray(budget.items)||!budget.items.length||budget.items.length>200||Object.keys(budget.items).length!==budget.items.length)throw fail('El presupuesto ya no está disponible para anticipación.');}
 function create({draftView,simulator}){
  if(typeof draftView?.view!=='function'||typeof simulator?.validate!=='function')throw TypeError('Falta el modelo canónico de preparación.');
  function editable(list,effective=list?.simuladorParaguay){
   structural(list);
   if(effective){if(effective.version!==6)throw fail('Abrí y guardá la preparación vigente antes de sumar orígenes.');simulator.validate({...effective,parameters:effective.parameters??{}});}
  }
  function resolve({list,draft=null,counter=null}){
   structural(list);
   const revision=list._svReadRevision??0;
   if(!Number.isSafeInteger(revision)||revision<0)throw fail('La revisión de la preparación cambió.');
   if(draft!==null&&(!plain(draft)||draft.schema!==1||draft.flow!=='exterior-direct'||draft.status!=='draft'||!Number.isSafeInteger(draft.revision)||draft.revision<1||!Number.isSafeInteger(draft.sourceReadRevision)||draft.sourceReadRevision<0||draft.sourceReadRevision>revision))throw fail('El borrador de compra cambió.');
   if(counter!==null&&(!plain(counter)||!Number.isSafeInteger(counter.revision)||counter.revision<0||draft===null||counter.revision>=draft.revision))throw fail('La preparación fue descartada.');
   const result=draftView.view({list:{...list,_svReadRevision:revision},draft});
   result.simulator.parameters=result.simulator.parameters??{};
   editable(list,result.simulator);
   return {...result,draft};
  }
  return Object.freeze({structural,validBudget,editable,resolve});
 }
 return Object.freeze({create,structural,validBudget});
});
