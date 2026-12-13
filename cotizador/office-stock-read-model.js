(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVV4OfficeStockReadModel=api;})(globalThis,function(){
 'use strict';
 // Same legacy shape boundary as purchase-order-models.stockFactory.clean.
 // Read-only classification: never normalizes or writes an operational record.
 const legacyFields=Object.freeze(['reservado','asignaciones','consumido','rendicionesOT','confirmacionesOT','regularizacionesOT','cancelacionesOT','correccionesOT']);
 const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0,revision=v=>Number.isSafeInteger(v)&&v>=0;
 function project(original){
  if(!original||typeof original!=='object'||Array.isArray(original))return{inventory:null,inventoryState:'pending',available:null,legacyFields:[],reason:'missing-or-invalid'};
  const legacy=legacyFields.filter(k=>Object.hasOwn(original,k)),inventory={};
  for(const k of ['general','enCompra','stockFlowRevision','reservado','consumido'])if(Object.hasOwn(original,k)){const value=original[k];if(value!==null&&(!['number','string','boolean'].includes(typeof value)||typeof value==='number'&&!Number.isFinite(value)))return{inventory:null,inventoryState:'pending',available:null,legacyFields:legacy,reason:'invalid-scalar'};inventory[k]=value;}
  inventory.revision=original._svReadRevision??0;
  if(legacy.length)return{inventory,inventoryState:'legacy',available:null,legacyFields:legacy,reason:'legacy-shape'};
  const known=number(original.general)&&revision(original.stockFlowRevision)&&revision(inventory.revision)&&(!Object.hasOwn(original,'enCompra')||number(original.enCompra));
  return{inventory:known?inventory:null,inventoryState:known?'ready':'pending',available:known?original.general:null,legacyFields:[],reason:known?null:'quantity-or-revision'};
 }
 function pending(original,reason){return{...project(original),inventory:null,inventoryState:'pending',available:null,reason};}
 return Object.freeze({project,pending,legacyFields});
});
