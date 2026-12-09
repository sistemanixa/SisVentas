'use strict';
const {AsyncLocalStorage}=require('node:async_hooks'),M=require('./product-picker-search-model');
const Reader=require('./product-picker-rtdb-reader'),Source=require('./product-picker-source'),HTTP=require('./product-picker-http'),Reference=require('./product-picker-ot-reference');
function create({auth,databaseURL,accessToken,cursorKey,fetchImpl=fetch,enabled=false,now=Date.now,observe=()=>{},requestMs=15000,quoteProduct=require('./commercial-models/product-picker-quote.v1').quoteProduct,correctionAuthority}={}){
 const requestScope=new AsyncLocalStorage(),paths=Object.freeze([HTTP.SEARCH,HTTP.VERIFY,HTTP.REFERENCE]);
 if(enabled!==true||typeof auth?.verifyIdToken!=='function'||!Buffer.isBuffer(cursorKey)||cursorKey.length<32)return Object.freeze({paths,enabled:false,handle:async()=>{throw Object.assign(Error('El selector remoto todavía no está habilitado.'),{statusCode:503,code:'SV_PRODUCT_PICKER_NOT_READY'});}});
 const reader=Reader.create({databaseURL,accessToken,fetchImpl,requestMs,requestScope,observe});
 async function authorize(req){req.signal?.throwIfAborted();const bearer=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i);if(!bearer)throw Object.assign(Error('Sesión requerida.'),{statusCode:401,code:'SV_PRODUCT_PICKER_AUTH'});let claims;try{claims=await auth.verifyIdToken(bearer[1],true);}catch{throw Object.assign(Error('La sesión venció.'),{statusCode:401,code:'SV_PRODUCT_PICKER_AUTH'});}req.signal?.throwIfAborted();if(!M.key(claims?.uid))throw Object.assign(Error('Identidad inválida.'),{statusCode:403,code:'SV_PRODUCT_PICKER_AUTH'});return{uid:claims.uid,claims};}
 async function verifyActor(actor){const req=requestScope.getStore()?.request;if(!req)throw Error('Falta el contexto HTTP auténtico.');const current=await authorize(req);if(M.digest(current)!==M.digest(actor))throw Object.assign(Error('La sesión cambió.'),{statusCode:403,code:'SV_PRODUCT_PICKER_AUTH'});}
 const source=Source.create({...reader,verifyActor,quoteProduct,cursorKey,now,metrics:observe});
 const canonicalCorrection=correctionAuthority??require('./ot-installed-product-policy').authority;
 const reference=Reference.create({...reader,quoteProduct,authorizeCorrection:async actor=>{await verifyActor(actor);return canonicalCorrection(reader.read,actor);}});
 const http=HTTP.create({authorize,source,reference,requestScope});
 return Object.freeze({paths,enabled:true,handle:http.handle});
}
module.exports=Object.freeze({create});
