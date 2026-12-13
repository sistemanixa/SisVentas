(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.SVPurchaseExteriorCancelUI=factory();})(globalThis,function(){
 'use strict';
 const fail=m=>Object.assign(Error(m),{code:'SV_PURCHASE_LOCAL_NOT_READY'});
 function create({planner,capture,current,operationId,now=Date.now}){
  if([planner?.cancel,capture,current,operationId,now].some(f=>typeof f!=='function'))throw TypeError('Faltan puertos de cancelación.');
  let busy=false;
  async function cancel({listKey}){
   if(busy)throw fail('Ya se está verificando esta preparación.');busy=true;
   try{const actor=capture();if(!current(actor))throw fail('La sesión cambió.');
    const result=await planner.cancel({listKey,operationId:operationId(),at:now()});
    if(!current(actor))throw fail('La sesión cambió.');
    // Local planner currently cannot certify atomic projection/Rules/readback.
    // No generic commit injection: a future adapter requires explicit review.
    if(result?.readyToCommit!==true)throw fail('Cancelación no habilitada: falta composición atómica y confirmación de la preparación.');
    throw fail('Falta el adaptador verificado de cancelación.');
   }finally{busy=false;}
  }
  return Object.freeze({cancel});
 }
 return Object.freeze({create});
});
