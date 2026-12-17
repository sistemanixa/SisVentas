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
  const adapter=Adapter.create({...ports,pendingStorage:sessionStorage,databaseId:databaseId(databaseURL)});
  return Object.freeze({...Bridge.create({adapter,readConfirmed}),resolveReceipt:adapter.resolveReceipt});
 }
 return Object.freeze({create});
});
