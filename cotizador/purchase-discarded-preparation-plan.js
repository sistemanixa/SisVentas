'use strict';
const F=require('./sale-financial-dependencies-model');
const Ref=require('./purchase-split-reference-guard');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('La preparación tiene movimientos o cambió. Volvé a revisarla.'),{code:'SV_PURCHASE_BUSINESS_REVIEW',statusCode:409});
const pending=['aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo','recepcionPendiente','cancelacionPendiente','generacionPendiente'];
function sourcePlan(listKey,list,{orders={}}={}){
 if(!key(listKey)||!list||!['venta','conjunta','stock_paraguay'].includes(list.origen)||pending.some(f=>list[f])||list.compraConjuntaId||list.splitBase)throw fail();
 const received=list.compraConfirmacion||list.stockExistenteReservado||list.exteriorCloseOperationId||['recibida','cerrada','ordenada'].includes(list.estado)||Object.keys(orders||{}).length||Object.keys(list.ordenesIds||{}).length||list.simuladorParaguay?.exteriorAppliedAt||list.simuladorParaguay?.exteriorAppliedBy;
 if(list.origen==='venta'){
  if(!key(list.ventaFbKey))throw fail();
  const after=structuredClone(list);
  if(received){if(!list.preparacionExteriorEliminada||!list.exteriorCanceladoEn)throw fail();delete after.preparacionExteriorEliminada;}
  else{if(!['preparacion','borrador','cancelada','anulada'].includes(list.estado))throw fail();for(const f of ['simuladorParaguay','comprobantesCompra','preparacionExteriorEliminada','nombreLista'])delete after[f];}
  return {path:'sisventas/listas_materiales/'+listKey,before:list,after};
 }
 if(received||list.ventaFbKey||list.ventaId||!['preparacion','borrador','cancelada','anulada'].includes(list.estado))throw fail();
 if(list.aplicacionExteriorId&&(!['cancelada','anulada'].includes(list.estado)||!list.exteriorCanceladoEn||!(list.cancelacionExteriorAplicada===true||key(list.cancelacionExteriorAplicada))))throw fail();
 return{path:'sisventas/listas_materiales/'+listKey,before:list,after:null};
}
async function plan({request,read,query}){
 const b=request.input;if(Object.keys(b).sort().join(',')!=='expectedHash,listKey'||!key(b.listKey)||typeof query!=='function')throw fail();
 const path='sisventas/listas_materiales/'+b.listKey,list=await read(path);if(!list||F.sourceDigest(list)!==b.expectedHash)throw fail();
 const [draft,counter,orders]=await Promise.all([read('sv_purchase_exterior_drafts/'+b.listKey),read('sv_purchase_exterior_draft_counters/'+b.listKey),query('sisventas/ordenes','listaMaterialesId',b.listKey)]);
 if(orders!==null&&(!orders||typeof orders!=='object'||Array.isArray(orders)))throw fail();
 if(draft!==null||counter?.status!=='discarded'||counter.schema!==1||!key(counter.operationId)||!Number.isSafeInteger(counter.revision)||counter.revision<1)throw fail();
 if(list.origen==='conjunta'&&(!list.desagrupada||!list.splitManifest))throw fail();
 await Ref.check({recordKey:b.listKey,record:list,read});
 return{purpose:'purchase-delete',records:[sourcePlan(b.listKey,list,{orders})],preconditions:[{path:'sv_purchase_exterior_drafts/'+b.listKey,present:false},{path:'sv_purchase_exterior_draft_counters/'+b.listKey+'/operationId',present:true,value:counter.operationId},{path:'sv_purchase_exterior_draft_counters/'+b.listKey+'/revision',present:true,value:counter.revision}]};
}
module.exports=Object.freeze({sourcePlan,plan});
