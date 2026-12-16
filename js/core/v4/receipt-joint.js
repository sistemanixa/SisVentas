(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('../purchase-canonical-projections.v1'));
 else root.SVReceiptJointV4=factory(root.SVPurchaseCanonicalProjections);
})(globalThis,function(canonical){
 'use strict';
 const conflict=()=>Object.assign(Error('Recepción incompatible.'),{code:'SV_OC_RECEIPT_CONFLICT'});
 const entries=o=>Object.keys(o).sort().map(k=>[k,o[k]]);
 function digest({patch,preconditions,operationId}){
  return canonical.financial.digest(['receipt-v4',operationId,entries(preconditions),entries(patch)]);
 }
 function client(sendIntent,readReceiptOrigin){
  if(typeof sendIntent!=='function')throw TypeError('Falta confirmación conjunta.');
  return Object.freeze({create({current,actor,cutId}){
   const uid=actor.uid;
   const jointRecovery=Object.freeze({cutId,async read(operationId,orderKey){
    if(!current()||typeof readReceiptOrigin!=='function')throw conflict();
    const record=await readReceiptOrigin({operationId,orderKey,uid,cutId});
    if(!current())throw conflict();
    return record;
   }});
   return Object.freeze({jointRecovery,async compareAndUpdate(request){
    const {patch,preconditions,operationId}=request;
    const paths=Object.keys(patch).filter(k=>/^sisventas\/ordenes\/[^/]+$/.test(k));
    const path=paths[0],events=patch[path]?.recepciones?.filter(r=>r.id===operationId);
    if(paths.length!==1||events?.length!==1||events[0].usuario!==uid||
       request.actor.uid!==uid||preconditions['sisventas/config/stockFlow']?.cutId!==cutId||!current())throw conflict();
    const {ts,items}=events[0];
    const lines=items.map(({index,cantidad,costoUnitarioReal,proveedorKey,proveedor})=>
     ({index,quantity:cantidad,unitCost:costoUnitarioReal,providerKey:proveedorKey,provider:proveedor}));
    return sendIntent({orderKey:path.split('/')[2],operationId,stamp:ts,lines,
     expectedRevision:preconditions[path]._svReadRevision??0,hash:digest(request)});
   }});
  }});
 }
 return Object.freeze({client,digest});
});
