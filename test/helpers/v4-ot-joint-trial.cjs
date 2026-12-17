'use strict';
// Explicit Node fixture only. No listener, port, app config or real fetch on import.
function loadJoint(){
 const sandbox={SVPurchaseCanonicalProjections:require('../../js/core/purchase-canonical-projections.v1')};
 require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../../js/core/v4/ot-joint-session'),'utf8'),sandbox);
 return sandbox.SVOTJointV4;
}
const Transport=require('../../js/core/v4/receipt-transport');
const Session=require('../../js/core/v4/session');
const Lifecycle=require('../../js/modules/ot-lifecycle');
const databaseURL='https://demo.invalid',serviceOrigin='https://service.invalid';
const active=new WeakSet();
const refuse=()=>{throw Object.assign(Error('El ensayo de OT no está disponible.'),{code:'SV_OT_TRIAL'});};
const events=['sisventas:session-ready','sisventas:session-ended','sisventas:session-changed',
 'sisventas:role-changed','sisventas:permissions-changed','sisventas:database-changed','firebase-ready'];

async function install(root,{cutId,readFresh,send,signal,verifyCoverage,provider:injected}={}){
 if(!root||root===globalThis||root.location||root.fbApp?.options?.databaseURL!==databaseURL||
    root.SVOTDirectConfig?.enabled||active.has(root)||typeof readFresh!=='function'||
    typeof send!=='function'||!root.SVServiceAuth?.headers||!root.document?.addEventListener||
    !root.document.removeEventListener||signal?.aborted)refuse();
 const doc=root.document,controller=new AbortController();
 // Keep the original host, fetch, SDK, session binding and lifecycle untouched.
 const host=Object.create(root,{
  document:{value:new EventTarget()},fetch:{value:request},fbRef:{value:refuse},fbUpdate:{value:refuse},
  SVV4Session:{value:Session},SVOTDirectHost:{value:require('../../js/core/ot-direct-host.v1')},
  SVOTFirebaseRead:{value:require('../../js/core/ot-firebase-read.v1')},
  SVStockCleanOTSession:{value:require('../../js/core/stock-clean-ot-session.v1')}
 });
 const lifecycle=Lifecycle.create(host),session=Session.bind(host);
 Object.defineProperty(host,'SVOTLifecycle',{value:lifecycle});
 let actor;
 function current(){
  return !controller.signal.aborted&&root.document===doc&&root.fbApp?.options?.databaseURL===databaseURL&&
   !root.SVOTDirectConfig?.enabled&&session.current(actor)&&!actor.viewing&&
   session.canOpen(actor,'ordentrabajo')&&session.canRead(actor,'ordenesTrabajo');
 }
 function dispose(){
  if(controller.signal.aborted)return;
  controller.abort();
  lifecycle.uninstallDirect();
  for(const event of events)doc.removeEventListener(event,dispose);
  signal?.removeEventListener('abort',dispose);
  session.dispose();
  active.delete(root);
 }
 async function request(url,options){
  if(!current()||options.redirect!=='error'||options.credentials!=='omit'||options.cache!=='no-store')refuse();
  const abort=AbortSignal.any([controller.signal,options.signal]);
  abort.throwIfAborted();
  const u=new URL(url);
  let response;
  if(options.method==='GET'&&u.origin===databaseURL&&u.pathname.endsWith('.json')&&u.searchParams.get('auth')==='synthetic'){
   const value=await readFresh(decodeURIComponent(u.pathname.slice(1,-5)),abort);
   if(value===undefined)refuse();
   response=Response.json(value);
  }else if(options.method==='POST'&&url===serviceOrigin+'/v4/ot/materials'&&options.headers?.Authorization==='Bearer synthetic'){
   const result=await send(options.body,options.headers.Authorization,abort);
   response=Response.json(result.body,{status:result.status});
  }else refuse();
  abort.throwIfAborted();
  if(!current())refuse();
  return response;
 }
 active.add(root);
 try{
  actor=session.capture();
  if(!current())refuse();
  for(const event of events)doc.addEventListener(event,dispose);
  signal?.addEventListener('abort',dispose,{once:true});
  const SVOTJointV4=loadJoint(),provider=injected===undefined?Transport.create({databaseURL,serviceOrigin}):injected;
  await SVOTJointV4.install(host,{provider,verifyCoverage,cutId,signal:controller.signal,confirmCut:async()=>current()});
  if(!current()||lifecycle.route('delivery')!=='direct')refuse();
  return Object.freeze({lifecycle,dispose,current});
 }catch(error){dispose();throw error;}
}
module.exports=Object.freeze({install});
