(function(root,factory){
 const api=typeof module==='object'&&module.exports
  ?factory(require('./stock-clean-ot-adapter.v1'),require('./stock-clean-ot-lifecycle-bridge.v1'))
  :factory(root.SVStockCleanOTAdapter,root.SVStockCleanOTLifecycleBridge);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVStockCleanOTSession=api;
})(globalThis,function(Adapter,Bridge){
 'use strict';
 function databaseId(databaseURL){
  const url=new URL(databaseURL);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)throw TypeError('Base de datos no válida.');
  const id=url.hostname.replace(/[^a-z0-9-]/g,char=>'_'+char.charCodeAt(0).toString(16));
  if(id.length>128)throw TypeError('Identificador de base demasiado largo.');
  return id;
 }
 function create({sessionStorage,databaseURL,readConfirmed,...ports}){
  if(!sessionStorage||typeof readConfirmed!=='function')throw TypeError('Faltan los puertos de sesión de OT.');
  const db=databaseId(databaseURL);
  const adapter=Adapter.create({...ports,pendingStorage:sessionStorage,databaseId:db});
  const bridge=Bridge.create({adapter,readConfirmed});
  // Explicit ACK only. The adapter checks the exact certificate and every
  // pointer before consuming the pending intent. Never certify a cached OT.
  async function resolveReceipt(otKey){
   const actor=ports.capture();
   if(!actor?.uid||!ports.current(actor))throw Object.assign(Error('La sesión cambió.'),{code:'SV_STOCK_SESSION'});
   const slot='sv.stock.pending.v1:'+db+':'+JSON.stringify([actor.uid,otKey]);
   const raw=sessionStorage.getItem(slot);
   if(raw===null)return {status:'none'};
   const {operationId,expected}=JSON.parse(raw);
   const cert=expected?.certificate,groups=cert?.groups,ptr=expected?.pointers;
   // Delivery only. A truncated pending record must never skip SKU evidence.
   const valid=cert?.kind==='delivery'&&cert.operationId===operationId&&cert.otKey===otKey&&
    cert.authority?.uid===actor.uid&&Array.isArray(groups)&&groups.length>0&&
    groups.length===cert.groupCount&&ptr&&Object.keys(ptr).length===groups.length&&
    groups.every((g,i)=>g?.index===i&&g.operationId===operationId&&Object.hasOwn(ptr,g.productKey)&&
     ptr[g.productKey]?.group===i&&ptr[g.productKey].otKey===otKey&&ptr[g.productKey].operationId===operationId);
   if(!valid)return {status:'unknown',operationId};
   const result=await adapter.resolve({otKey});
   if(result.status!=='committed')return result;
   if(result.operationId!==operationId||sessionStorage.getItem(slot)!==null)return {status:'unknown',operationId};
   return {status:'committed',operationId:result.operationId,requiresRefresh:true};
  }
  return Object.freeze({...bridge,resolveReceipt});
 }
 return Object.freeze({create});
});
