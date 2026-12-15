'use strict';
// Synthetic identity/HTTP boundary only. Product commands, guard and projections are real.
const assert=require('node:assert/strict');
const {start}=require('../../scripts/dev-client-accounts.cjs');
const {createLaborGuard}=require('../../cotizador/labor-guard');
const {createLaborWriteGateway}=require('../../cotizador/labor-write-gateway');
const {createPaymentCommands}=require('../../cotizador/payment-commands');
const {createBusinessAuth}=require('../../cotizador/user-access');
async function create(){
 const local=await start({financial:true}),{backend}=local;
 const identities={a:{uid:'u',token:'synthetic-payment-a'},b:{uid:'payment_b',token:'synthetic-payment-b'}};
 // This specific synthetic sale is 100 final, without VAT. The generic dev
 // source omits conIva, which the canonical sale model interprets as +21%.
 // Preserve its stored amount, PVP and cost; make that input explicit.
 backend.state.sisventas.ventas.s120.conIva=false;
 assert.equal(require('../../cotizador/commercial-models/sales-read-model').saleTotal(backend.get('sisventas/ventas/s120')),100);
 backend.state.sv_chat_roles.payment_b=structuredClone(backend.state.sv_chat_roles.u);
 // The inherited one-user store recognizes only its closure-local token 'u'.
 // This scoped synthetic read boundary supports BOTH authenticated fixture UIDs;
 // product PaymentCommands still checks the live role/action before/after reads.
 // It is deliberately limited to this account's individual payment records.
 backend.store.readAsUser=async(path,actor)=>{
  if(!Object.values(identities).some(a=>a.uid===actor?.uid)||actor?.claims?.uid!==actor?.uid||backend.get('sv_chat_roles/'+actor.uid)?.activo!==true)throw Object.assign(Error('Actor de ensayo no autorizado'),{statusCode:403});
  if(!/^sisventas\/pagos\/[A-Za-z0-9_-]+$/.test(path))throw Object.assign(Error('Lectura fuera del cobro de ensayo'),{statusCode:403});
  const value=backend.get(path);if(value&&value.ventaFbKey!=='s120')throw Object.assign(Error('Cobro de otra cuenta'),{statusCode:403});
  backend.reads.push(['user',path]);return value;
 };
 const db={ref:path=>({get:async()=>({val:()=>backend.get(path)})})};
 const verifier={verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);const actor=Object.values(identities).find(a=>a.token===token);if(!actor)throw Object.assign(Error('Sesión sintética inválida'),{statusCode:401});return{uid:actor.uid,name:'Operador sintético '+actor.uid,passwordAccessVersion:1};}};
 // Model only conditional RAM lease acquisition at the storage boundary. The
 // original single-request fixture asserts an empty lease instead of returning 423.
 // This is not a Firebase atomicity or permission implementation.
 const acquire=backend.store.acquire.bind(backend.store);
 backend.store.acquire=async(...args)=>{if(backend.get('sv_labor_guard'))throw Object.assign(Error('Lease RAM ocupado'),{statusCode:423});return acquire(...args);};
 const auth=createBusinessAuth(verifier,db),guard=createLaborGuard({store:backend.store,commercialPages:true,clientAccounts:true,delay:ms=>new Promise(resolve=>setTimeout(resolve,ms))});
 const gateway=createLaborWriteGateway({auth,db,store:backend.store,guard,enabled:true});
 const commands=createPaymentCommands({authorize:gateway.authorize,db,store:backend.store,guard,enabled:true});
 const statement=require('../../cotizador/client-account-statement').create({auth,db,enabled:true});
 const documents=require('../../cotizador/client-account-documents').create({auth,db,enabled:true});
 const original=local.server.listeners('request')[0],events=[];let gate=null;
 function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));}
 async function execute(req,res,body){let event;try{const actor=await commands.authorize(req);event={uid:actor.uid,body:structuredClone(body)};events.push(event);const result=await commands.execute(actor,body);event.status=200;event.result=structuredClone(result);json(res,200,result);}catch(error){if(event){event.status=error.statusCode||503;event.error=error.message;}json(res,error.statusCode||503,{ok:false,code:error.code,mensaje:error.message});}}
 local.server.removeAllListeners('request');
 local.server.on('request',async(req,res)=>{try{
  const url=new URL(req.url,local.url);
  if(url.pathname==='/fixture.js'){
   const actor=identities[url.searchParams.get('actor')];assert(actor,'Identidad de ensayo requerida');
   // Obtain the unmodified fixture from its own request handler, then append identity setup
   // before any product scripts run. No action function is replaced.
   let source='';const capture={setHeader(){},end(value){source+=value||'';}};await original({...req,url:'/fixture.js'},capture);
   assert(source.includes('window.currentUserUid='));
   const setup=`\n// Synthetic actor setup; no product action overrides.\nwindow.currentUserUid=${JSON.stringify(actor.uid)};window.currentUser='Operador sintético';window.fbAuth.currentUser={uid:${JSON.stringify(actor.uid)},getIdToken:async()=>${JSON.stringify(actor.token)}};window.SVServiceAuth.headers=async headers=>({...headers,Authorization:'Bearer '+${JSON.stringify(actor.token)}});window.fbPush=()=>({key:${JSON.stringify('payment-ui-'+actor.uid+'-')}+crypto.randomUUID()});\n`;
   res.setHeader('Content-Type','text/javascript');return res.end(source+setup);
  }
  if(url.pathname==='/'){
   const actor=url.searchParams.get('actor');assert(identities[actor]);let html='';const capture={setHeader(){},end(value){html+=value||'';}};await original({...req,url:'/'},capture);
   assert(html.includes('src="/fixture.js"'));html=html.replace('src="/fixture.js"','src="/fixture.js?actor='+actor+'"');res.setHeader('Content-Type','text/html;charset=utf-8');return res.end(html);
  }
  if(url.pathname==='/cobranzas/operacion'){
   assert.equal(req.method,'POST');let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
   if(gate){const active=gate;active.requests.push({req,res,body});if(active.requests.length===2){clearTimeout(active.timer);gate=null;await Promise.all(active.requests.map(r=>execute(r.req,r.res,r.body)));}return;}
   return await execute(req,res,body);
  }
  if(url.pathname==='/cuentas/extracto')return json(res,200,{ok:true,...await statement.load(req,Object.fromEntries(url.searchParams))});
  if(['/cuentas/comprobante','/cuentas/comprobante-embebido'].includes(url.pathname))return json(res,200,{ok:true,...await documents[url.pathname.endsWith('embebido')?'load':'loadPayment'](req,Object.fromEntries(url.searchParams))});
  return original(req,res);
 }catch(error){json(res,error.statusCode||400,{ok:false,mensaje:error.message});}});
 return{...local,identities,events,authorize:gateway.authorize,
  armRace(){assert.equal(gate,null);gate={requests:[]};const active=gate;active.timer=setTimeout(()=>{gate=null;for(const r of active.requests)json(r.res,503,{ok:false,mensaje:'No llegó el segundo operador al transporte de ensayo'});},12000);},
  async close(){if(gate){clearTimeout(gate.timer);for(const r of gate.requests)json(r.res,503,{ok:false,mensaje:'Ensayo cerrado'});gate=null;}local.server.closeAllConnections();await new Promise(resolve=>local.server.close(resolve));}
 };
}
module.exports={create};
