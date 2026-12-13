(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SVStockCleanCommit=api;
})(globalThis,function(){
 'use strict';
 const path='sisventas/config/stockFlow';
 const technical=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
 const fail=(code,message)=>Object.assign(Error(message),{code});
 const deniedCodes=new Set(['PERMISSION_DENIED','permission-denied','database/permission-denied','VALIDATION_FAILED','validation-failed','database/validation-failed']);
 // RTDB puede leer hijos numéricos como array y omite los valores null.
 // Comparar por clave original conserva índices dispersos, ceros y tipos.
 const childKeys=node=>Object.keys(node).filter(key=>node[key]!==null);
 function equal(left,right){
  if(left===right)return true;
  if(!left||!right||typeof left!=='object'||typeof right!=='object')return false;
  const keys=childKeys(left);
  return keys.length===childKeys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&equal(left[key],right[key]));
 }
 function create({readFresh,update,current}){
  if([readFresh,update,current].some(fn=>typeof fn!=='function'))throw TypeError('Faltan los puertos de stock.');
  async function fence(expected){
   if(!current())throw fail('SV_STOCK_SESSION','La sesión cambió.');
   const value=await readFresh(path);
   if(!current())throw fail('SV_STOCK_SESSION','La sesión cambió.');
   if(value?.schema!==1||value.ready!==true||!technical(value.cutId)||expected!==undefined&&value.cutId!==expected){
    throw fail('SV_STOCK_NOT_READY','El circuito de stock cambió. Volvé a abrir la operación.');
   }
   return value.cutId;
  }
  async function resolve({operationId,expected,readEvidence}){
   if(!technical(operationId)||typeof readEvidence!=='function'||!expected?.certificate||
    expected.certificate.operationId!==operationId||!technical(expected.certificate.cutId)||
    !technical(expected.certificate.kind)||!technical(expected.certificate.otKey)||
    !Number.isSafeInteger(expected.certificate.afterOTRevision)||!Array.isArray(expected.certificate.lines)||
    !Array.isArray(expected.certificate.groups)||!expected.pointers||typeof expected.pointers!=='object'){
    throw TypeError('Falta identificar el contenido de la operación.');
   }
   const intent=structuredClone(expected);
   if(!current())throw fail('SV_STOCK_SESSION','La sesión cambió.');
   const evidence=await readEvidence();
   if(!current())throw fail('SV_STOCK_SESSION','La sesión cambió.');
   return equal(intent,evidence)?{status:'committed',operationId}:{status:'unknown',operationId};
  }
  async function commit({cutId,operationId,patch}){
   if(!technical(cutId)||!technical(operationId)||!patch||!Object.keys(patch).length)throw TypeError('Falta preparar la operación.');
   await fence(cutId);
   if(!current())throw fail('SV_STOCK_SESSION','La sesión cambió.');
   try{await update(patch);}
   catch(cause){
    if(deniedCodes.has(cause?.code))throw Object.assign(fail('SV_STOCK_WRITE_REJECTED','Firebase rechazó el guardado. Revisá la operación.'),{cause,operationId});
    throw Object.assign(fail('SV_STOCK_WRITE_UNCONFIRMED','Revisá el estado de la misma operación antes de repetir.'),{cause,operationId});
   }
   if(!current())throw Object.assign(fail('SV_STOCK_CONTEXT_RETIRED','El guardado se confirmó. Volvé a abrir el registro.'),{committed:true,operationId});
   return {status:'committed',operationId};
  }
  return Object.freeze({fence,commit,resolve});
 }
 return Object.freeze({create});
});
