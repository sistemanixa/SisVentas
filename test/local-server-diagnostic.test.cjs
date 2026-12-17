'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('../js/core/session-recovery');
const error=()=>Object.assign(Error('No se pudo descargar [distribuidora]'),{code:'SV_ASSET_LOAD'});
const env=fetch=>({location:{hostname:'127.0.0.1',href:'http://127.0.0.1:8766/'},fetch,setTimeout,clearTimeout});
test('servidor local sin conexión se identifica sin perder la causa ni cerrar la sesión',async()=>{const original=error(),e=await R.diagnoseLocalServer(original,env(async(url,options)=>{const u=new URL(url);assert.equal(u.origin,'http://127.0.0.1:8766');assert.match(u.pathname,/^\/__sv_local_probe__\//);assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');throw TypeError('Failed to fetch');}));assert.equal(e,original);assert.equal(e.localServerUnavailable,true);assert.match(e.userMessage,/El servidor local está apagado/);assert.match(e.userMessage,/Reintentar carga/);assert.equal(e.code,'SV_ASSET_LOAD');assert.match(e.message,/distribuidora/);assert.equal(R.recoverable(e),true);});
test('un módulo ausente no se confunde con servidor apagado si este responde404 o503',async()=>{for(const status of [404,503]){const e=await R.diagnoseLocalServer(error(),env(async()=>({status,type:'basic'})));assert.equal(e.localServerUnavailable,undefined);assert.equal(e.userMessage,undefined);}});
test('un índice cacheado200 no demuestra servidor vivo; la respuesta fresca debe identificar la prueba',async()=>{let e=await R.diagnoseLocalServer(error(),env(async()=>({status:200,headers:{get:()=>null}})));assert.equal(e.localServerUnavailable,true);e=await R.diagnoseLocalServer(error(),env(async url=>({status:200,headers:{get:()=>new URL(url).pathname.split('/').pop()}})));assert.equal(e.localServerUnavailable,undefined);});
test('no atribuye a servidor local un fallo en producción ni un rechazo de permisos',async()=>{let calls=0;const config=env(async()=>{calls++;throw Error('No debe consultar');});config.location.hostname='ventas.sistemanixa.com';await R.diagnoseLocalServer(error(),config);config.location.hostname='127.0.0.1';await R.diagnoseLocalServer(Object.assign(error(),{status:403}),config);assert.equal(calls,0);});
test('la comprobación de servidor también tiene límite y aborta su solicitud',async()=>{let signal;const config=env((_url,options)=>{signal=options.signal;return new Promise(()=>{});});config.setTimeout=fn=>setImmediate(fn);config.clearTimeout=clearImmediate;const e=await R.diagnoseLocalServer(error(),config);assert.equal(signal.aborted,true);assert.equal(e.localServerUnavailable,true);});
test('V4-58 el diagnóstico no adjunta la ruta, referencia ni datos de la operación',async()=>{
 let request;const e=env(async(url,options)=>{request={url,options};return{status:404}});
 e.location.href='http://127.0.0.1:8766/cliente-ficticio/venta-ficticia?ref=privada#cuenta';
 await R.diagnoseLocalServer(error(),e);
 assert.match(new URL(request.url).pathname,/^\/__sv_local_probe__\//);
 assert.doesNotMatch(JSON.stringify(request),/cliente-ficticio|venta-ficticia|privada|cuenta/);
 assert.equal(request.options.referrerPolicy,'no-referrer');assert.equal(request.options.redirect,'error');
 assert.equal(request.options.body,undefined);assert.equal(request.options.credentials,'omit');
});
test('V4-58 una ruta ajena al origen local no inicia diagnóstico',async()=>{
 let calls=0;const e=env(async()=>{calls++;return {status:404}});
 e.location.href='https://otro.invalid/';await R.diagnoseLocalServer(error(),e);assert.equal(calls,0);
});
