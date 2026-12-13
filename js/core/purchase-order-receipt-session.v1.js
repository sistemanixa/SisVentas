(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./purchase-order-receipt-adapter.v1'));
 else root.SVPurchaseOrderReceiptSession=factory(root.SVPurchaseOrderReceiptAdapter);
})(globalThis,function(Adapter){
 'use strict';
 function databaseId(database){
  const raw=database?.app?.options?.databaseURL;
  if(typeof raw!=='string'||!/^https:\/\/[a-z0-9.-]+\/?$/i.test(raw))throw TypeError('Falta una base HTTPS sin rutas ni parámetros.');
  const url=new URL(raw);
  const id=url.hostname.replaceAll('.','_');
  if(id.length>128||url.hostname.split('.').some(x=>!x||x.startsWith('-')||x.endsWith('-')))throw TypeError('Identificador de base no válido.');
  return id;
 }
 function create({database,activeDatabase,sessionStorage,current,...ports}={}){
  if(!database||typeof activeDatabase!=='function'||typeof current!=='function'||
     !sessionStorage||['getItem','setItem','removeItem'].some(k=>typeof sessionStorage[k]!=='function')){
   throw TypeError('Faltan la base, la sesión o el almacenamiento de recepción.');
  }
  const id=databaseId(database);
  function live(){
   try{return activeDatabase()===database&&databaseId(database)===id;}
   catch{return false;}
  }
  if(!live())throw Error('La base de compras cambió.');
  // Las referencias de lectura y escritura deben pertenecer a la misma instancia.
  return Adapter.create({...ports,pendingStorage:sessionStorage,databaseId:id,
   current:actor=>live()&&current(actor)});
 }
 return Object.freeze({create});
});
