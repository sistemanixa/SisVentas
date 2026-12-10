(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports={create:factory};else root.SVPurchaseCommercial=factory(root);})(typeof window==='object'?window:null,function create(root){
 'use strict';
 const Snapshot=typeof module==='object'&&module.exports?require('./purchase-source-snapshot.v1'):root.SVPurchaseSourceSnapshot,Writer=typeof module==='object'&&module.exports?require('./purchase-approved-writes'):root.SVPurchaseApprovedWritesFactory;
 const policy=()=>root.SVPurchaseActionPolicy||(typeof module==='object'&&module.exports?require('./purchase-action-policy.v1'):null);
 const allowed=(actor,kind,input,original)=>policy()?.allowed({role:actor.role,permissions:actor.permissions,kind,input,original})===true;
 const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?
  '['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 const snapshots=new WeakMap();let sdk,writer,tokenSession;
 const fail=()=>Object.assign(Error('Volvé a abrir Compras con tu cuenta para guardar.'),{code:'SV_PURCHASE_SESSION'});
 const denied=()=>Object.assign(Error('Tu rol no permite esta acción de Compras. Revisá los permisos en Roles.'),{code:'SV_PURCHASE_DENIED'});
 function session(){
  const user=root.fbAuth?.currentUser,role=root.currentRole,uid=root.currentUserUid,permissions=root.PERMISOS_ROLES?.[role],revision=permissions?.indiceRevision;
  if(!tokenSession||tokenSession.user!==user||uid!==user?.uid||tokenSession.epoch!==(root._svOperacionesSesionEpoch||0)||root._impersonacionOriginal||!Number.isSafeInteger(revision)||revision<0||!permissions)throw fail();
  const accessVersion=tokenSession.accessVersion;
  return {uid,role,permissions,permissionRevision:revision,accessVersion,authorityRevision:canonical([uid,role,tokenSession.epoch,revision,accessVersion,permissions])};
 }
 async function ready(){if(!sdk||!writer||root._impersonacionOriginal)throw fail();const user=root.fbAuth?.currentUser,epoch=root._svOperacionesSesionEpoch||0;if(!user||root.currentUserUid!==user.uid)throw fail();const token=await user.getIdTokenResult();if(user!==root.fbAuth?.currentUser||epoch!==(root._svOperacionesSesionEpoch||0))throw fail();tokenSession={user,epoch,accessVersion:token.claims?.svAccessVersion??null};const actor=session(),protocol=(await sdk.get(sdk.ref(root.fbDB,'sv_purchase_protocol/config'))).val();if(actor.authorityRevision!==session().authorityRevision||protocol?.schema!==1||protocol.ready!==true||protocol.approvalSchema!==2)throw Object.assign(Error('El guardado de Compras todavía no está habilitado.'),{code:'SV_PURCHASE_NOT_READY'});return actor;}
 function notifyStatus(){if(root.document&&typeof root.CustomEvent==='function')root.document.dispatchEvent(new root.CustomEvent('sisventas:purchase-write-status'));}
 function hasPending(){const uid=root.currentUserUid;return !!uid&&root.fbAuth?.currentUser?.uid===uid&&root.sessionStorage.getItem('sv:purchase:commercial:'+uid)!==null;}
 function pendingFor(uid){
  const raw=root.sessionStorage.getItem('sv:purchase:commercial:'+uid);
  return raw?JSON.parse(raw):null;
 }
 function canResolvePending(){
  const uid=root.currentUserUid,role=root.currentRole,permissions=root.PERMISOS_ROLES?.[role];
  if(!writer||!uid||root.fbAuth?.currentUser?.uid!==uid||root._impersonacionOriginal||
    !Number.isSafeInteger(permissions?.indiceRevision)||permissions.indiceRevision<0)return false;
  try{
   const pending=pendingFor(uid);
   return typeof pending?.operationId==='string'&&/^[-A-Za-z0-9_]{8,160}$/.test(pending.operationId)&&
    ['request','committing','projecting'].includes(pending.phase)&&typeof pending.kind==='string'&&
    !!pending.input&&typeof pending.input==='object'&&!Array.isArray(pending.input)&&
    allowed({role,permissions},'resolve',{targetOperationId:pending.operationId},pending);
  }catch(_){return false;}
 }
 function install(capabilities){if(sdk)throw Error('El guardado de Compras ya está preparado.');if(!Snapshot||!Writer)throw Error('Faltan los componentes de Compras.');sdk={...capabilities};writer=Writer({sdk,db:root.fbDB,session,subscribeSessionEnd:callback=>{root.document?.addEventListener('sisventas:session-ended',callback);return()=>root.document?.removeEventListener('sisventas:session-ended',callback);},makeId:()=> 'purchase_'+root.crypto.randomUUID(),allowed,descriptor:{get:uid=>{const raw=root.sessionStorage.getItem('sv:purchase:commercial:'+uid);return raw?JSON.parse(raw):null;},set:(uid,value)=>{root.sessionStorage.setItem('sv:purchase:commercial:'+uid,JSON.stringify(value));notifyStatus();},remove:uid=>{root.sessionStorage.removeItem('sv:purchase:commercial:'+uid);notifyStatus();}}});}
 async function capture(path){const actor=await ready();if(typeof path!=='string'||!/^sisventas\/(ordenes|listas_materiales|ventas)\/[-A-Za-z0-9_]{1,160}$/.test(path))throw fail();if(path.startsWith('sisventas/ordenes/')?policy()?.moduleAllowed(actor.role,actor.permissions,'ordenes')!==true:!allowed(actor,'prepare-sale',{}))throw denied();const value=(await sdk.get(sdk.ref(root.fbDB,path))).val();if(!value||actor.authorityRevision!==session().authorityRevision)throw fail();const result=Object.freeze({path,value:structuredClone(value),expectedHash:await Snapshot.digest(value)});if(actor.authorityRevision!==session().authorityRevision)throw fail();snapshots.set(result,{path,expectedHash:result.expectedHash,authorityRevision:actor.authorityRevision});return result;}
 async function execute(kind,input,snapshot){const actor=await ready();if(!allowed(actor,kind,input))throw denied();let expectedHash;
  if(kind==='manual-order'){if(snapshot)throw fail();expectedHash=await Snapshot.digest(null);}
  else{const saved=snapshots.get(snapshot),domain=kind==='prepare-sale'?'ventas':(['confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','joint-split','materialize-split'].includes(kind)||kind==='recover-journal'&&input.target==='list')?'listas_materiales':'ordenes',id=kind==='recover-journal'?input.key:domain==='ventas'?input.saleKey:domain==='ordenes'?input.orderKey:input.listKey;if(!saved||saved.authorityRevision!==actor.authorityRevision||saved.path!=='sisventas/'+domain+'/'+id)throw fail();expectedHash=saved.expectedHash;}
  if(actor.authorityRevision!==session().authorityRevision)throw fail();return writer.execute({kind,input:{...structuredClone(input),expectedHash}});
 }
 async function gatherSources(input){const actor=await ready();if(!allowed(actor,'gather-sources',input)||!input||!Array.isArray(input.sources)||input.sources.length<1||input.sources.length>20)throw fail();const expectedHash=input.preparationKey===null?await Snapshot.digest(null):input.expectedPreparationHash;if(typeof expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(expectedHash))throw fail();return writer.execute({kind:'gather-sources',input:{...structuredClone(input),expectedHash}});}
 async function resolvePending(){await ready();return writer.resolvePending();}
 function watchActive(callback){
  if(!sdk||typeof callback!=='function')throw fail();
  const user=root.fbAuth?.currentUser,uid=root.currentUserUid,db=root.fbDB,role=root.currentRole,epoch=root._svOperacionesSesionEpoch||0,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
  const sessionValid=root.svCapturarContextoOperacion?.();let closed=false,unsubscribe=null;
  const current=()=>!closed&&!!user&&user.uid===uid&&user===root.fbAuth?.currentUser&&uid===root.currentUserUid&&db===root.fbDB&&role===root.currentRole&&epoch===(root._svOperacionesSesionEpoch||0)&&revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&!root._impersonacionOriginal&&(!sessionValid||sessionValid());
  const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'];
  function changed(){if(!current())stop();}
  function stop(){if(closed)return;closed=true;unsubscribe?.();events.forEach(name=>root.document?.removeEventListener(name,name==='sisventas:session-ended'?stop:changed));}
  if(!current())throw fail();events.forEach(name=>root.document?.addEventListener(name,name==='sisventas:session-ended'?stop:changed));
  try{unsubscribe=sdk.onValue(sdk.ref(db,'sv_purchase_commercial_active'),snapshot=>{if(!current())return stop();callback({pending:snapshot.val()!==null});},()=>{if(!current())return stop();callback({pending:true,error:true});});if(closed)unsubscribe?.();}
  catch(error){stop();throw error;}return stop;
 }

 return Object.freeze({install,capture,execute,gatherSources,resolvePending,hasPending,canResolvePending,watchActive});
});
