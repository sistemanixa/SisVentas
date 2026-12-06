'use strict';
// Local, explicit transport budget, not a claim about a Firebase server limit.
const MAX_REQUEST_TARGET_BYTES=60000;
const TECHNICAL_ENVELOPE_RESERVE=16384;
const MAX_AUTH_CONTEXT_BYTES=60000,MAX_UPDATE_BYTES=8*1024*1024;
function requestTargetBytes(destination){const url=destination instanceof URL?destination:new URL(destination);return Buffer.byteLength(url.pathname+url.search,'utf8');}
function assertBudget(destination){const bytes=requestTargetBytes(destination);if(bytes>MAX_REQUEST_TARGET_BYTES)throw Object.assign(Error('Esta eliminación supera el tamaño de transporte previsto. No se envió el cambio de negocio; requiere revisión.'),{code:'SV_OT_DELETE_STOCK_TRANSPORT_REVIEW',statusCode:409,requestTargetBytes:bytes,requestTargetBudget:MAX_REQUEST_TARGET_BYTES});return bytes;}
function dynamicBytes({uid,actorClaims,bindings,productKeys,saleUnlink={}}){const keys=[...productKeys].sort(),url=new URL('https://budget.invalid/.json');url.searchParams.set('auth_variable_override',JSON.stringify({uid,token:{...actorClaims,svOTDeleteStockBindings:bindings,svOTDeleteStockProductKeys:keys,svOTDeleteStockProducts:'|'+keys.join('|')+'|',svOTDeleteStockSaleUnlink:saleUnlink}}));url.searchParams.set('print','silent');return requestTargetBytes(url);}
// The extra reserve is an ENFORCED writer invariant, not a guessed Firebase
// limit. Both the conservative preview and final writer use the same bound.
function estimateUpperBound(inputs){return dynamicBytes(inputs)+TECHNICAL_ENVELOPE_RESERVE;}
function assertEnvelopeBudget(destination,inputs){const bytes=assertBudget(destination),upper=estimateUpperBound(inputs);if(bytes>upper)throw Object.assign(Error('El encabezado técnico supera el presupuesto verificado. No se envió el cambio de negocio.'),{code:'SV_OT_DELETE_STOCK_TRANSPORT_REVIEW',statusCode:409});return bytes;}
function authDynamicBytes({uid,actorClaims,bindings,productKeys,saleUnlink={}}){const keys=[...productKeys].sort();return Buffer.byteLength(JSON.stringify({uid,token:{...actorClaims,svOTDeleteStockBindings:bindings,svOTDeleteStockProductKeys:keys,svOTDeleteStockProducts:'|'+keys.join('|')+'|',svOTDeleteStockSaleUnlink:saleUnlink}}),'utf8');}
function estimateAuthContextUpperBound(inputs){return authDynamicBytes(inputs)+TECHNICAL_ENVELOPE_RESERVE;}
function assertSDKBudget({patch,override,actorClaims}){
 const authContextBytes=Buffer.byteLength(JSON.stringify(override),'utf8'),updateBytes=Buffer.byteLength(JSON.stringify(patch),'utf8');
 const upper=estimateAuthContextUpperBound({uid:override.uid,actorClaims,bindings:override.token.svOTDeleteStockBindings,productKeys:override.token.svOTDeleteStockProductKeys,saleUnlink:override.token.svOTDeleteStockSaleUnlink});
 if(authContextBytes>MAX_AUTH_CONTEXT_BYTES||updateBytes>MAX_UPDATE_BYTES||authContextBytes>upper)throw Object.assign(Error('La eliminación supera el presupuesto de transporte previsto. No se envió el cambio de negocio; requiere revisión.'),{code:'SV_OT_DELETE_STOCK_TRANSPORT_REVIEW',statusCode:409});
 return{authContextBytes,updateBytes};
}
module.exports={MAX_REQUEST_TARGET_BYTES,TECHNICAL_ENVELOPE_RESERVE,requestTargetBytes,assertBudget,estimateUpperBound,assertEnvelopeBudget,MAX_AUTH_CONTEXT_BYTES,MAX_UPDATE_BYTES,estimateAuthContextUpperBound,assertSDKBudget};
