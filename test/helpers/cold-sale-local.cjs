'use strict';
// Adds only the already-existing production point-read contract to the full-app
// fixture. It never supplies a collection, fake readiness result or save action.
const assert=require('node:assert/strict'),path=require('node:path'),{createRequire}=require('node:module');
async function start(sourceRoot,options){
 const at=createRequire(path.join(sourceRoot,'cotizador/index.js')),local=await at('../test/fixtures/commercial-full-app.cjs').start(options),db={ref:p=>({get:async()=>({val:()=>local.backend.get(p)})})},authCalls=[],points=[];
 const ownership=at('./commercial-ownership').createCommercialOwnership({db,auth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'FICTICIO-SIN-VALIDEZ');assert.equal(revoked,true);authCalls.push({revoked});return {uid:'u'};}},enabled:true,readAsUser:(p,a)=>local.backend.store.readAsUser(p,a)});
 let gate=null,pending=0;const control={hold(){assert.equal(gate,null);let release;const promise=new Promise(r=>release=r);gate={promise,release};},release(){const current=gate;gate=null;current?.release();},get pending(){return pending;}};
 const handlers=local.server.listeners('request');local.server.removeAllListeners('request');
 local.server.on('request',async(req,res)=>{
  const url=new URL(req.url,'http://fixture.invalid'),match=url.pathname.match(/^\/comerciales\/ventas\/registro\/([A-Za-z0-9_-]{1,128})$/);
  if(req.method!=='GET'||!match||url.search){for(const handler of handlers)handler.call(local.server,req,res);return;}
  res.setHeader('Cache-Control','private, no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('Content-Type','application/json');points.push({key:match[1]});
  try{const actor=await ownership.authorize(req,'ventas',null),records=await ownership.visibleRecordsByIds(actor,'ventas',[match[1]]);if(!records[match[1]])throw Object.assign(Error('Registro no disponible'),{statusCode:404});const held=gate;if(held){pending++;try{await held.promise;}finally{pending--;}}res.end(JSON.stringify({ok:true,record:{...records[match[1]],fbKey:match[1]}}));}catch(e){res.writeHead(e.statusCode||503);res.end(JSON.stringify({ok:false,mensaje:e.statusCode?e.message:'Fixture point unavailable'}));}
 });
 return {...local,pointAuthCalls:authCalls,pointReads:points,pointControl:control};
}
module.exports={start};
