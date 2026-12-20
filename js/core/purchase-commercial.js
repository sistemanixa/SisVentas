(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports={create:factory};else root.SVPurchaseCommercial=factory(root);})(typeof window==='object'?window:null,function create(root,options){
 'use strict';


 function verifyExclusion(protocol,origin,time){
  const c=protocol?.receiptExclusion;
  if(protocol?.schema!==1||protocol.ready!==true||protocol.approvalSchema!==2||
     protocol.paymentHistorySession!==undefined||!c||Object.keys(c).sort().join(',')!=='databaseURL,expiresAt,issuedAt,purpose,schema'||
     c.schema!==1||c.purpose!=='receipt-v3-exclusive'||c.databaseURL!==origin||
     typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+$/.test(origin)||new URL(origin).origin!==origin||
     !Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt<0||
     c.expiresAt-c.issuedAt>300000||!Number.isSafeInteger(time)||time<c.issuedAt||time>=c.expiresAt)
   throw Object.assign(Error('La recepción comercial no está disponible. Podés consultar la orden.'),{code:'SV_OC_EXCLUSION_UNAVAILABLE'});
 }
 const paymentHistoryDemo=options?.paymentHistoryDemo;
 const Snapshot=typeof module==='object'&&module.exports?require('./purchase-source-snapshot.v1'):root.SVPurchaseSourceSnapshot,Writer=typeof module==='object'&&module.exports?require('./purchase-approved-writes'):root.SVPurchaseApprovedWritesFactory;
 const policy=()=>root.SVPurchaseActionPolicy||(typeof module==='object'&&module.exports?require('./purchase-action-policy.v1'):null);
 const allowed=(actor,kind,input,original)=>policy()?.allowed({role:actor.role,permissions:actor.permissions,kind,input,original})===true;
 const canonical=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?
  '['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 const snapshots=new WeakMap(),orderAccess=new WeakMap();let sdk,writer,tokenSession,binding;
 const fail=()=>Object.assign(Error('Volvé a abrir Compras con tu cuenta para guardar.'),{code:'SV_PURCHASE_SESSION'});
 const denied=()=>Object.assign(Error('Tu rol no permite esta acción de Compras. Revisá los permisos en Roles.'),{code:'SV_PURCHASE_DENIED'});
 function databaseId(db,app){
  const value=db?.app?.options?.databaseURL??app?.options?.databaseURL;
  let url;try{url=new URL(value);}catch{throw fail();}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw fail();
  if(db?.app&&app&&db.app!==app)throw fail();
  return url.origin;
 }
 function bindingCurrent(){
  try{return !!binding&&root.fbDB===binding.db&&root.fbApp===binding.app&&root.fbAuth===binding.auth&&root.sessionStorage===binding.storage&&databaseId(root.fbDB,root.fbApp)===binding.database;}catch{return false;}
 }
 function checkBinding(){if(!bindingCurrent())throw fail();}
 function legacyKey(uid){return 'sv:purchase:commercial:'+uid;}
 function descriptorKey(uid){return 'sv:purchase:commercial:v2:'+encodeURIComponent(binding.database)+':'+encodeURIComponent(uid);}
 function legacyPending(uid){return binding.storage.getItem(legacyKey(uid))!==null;}
 function readDescriptor(uid){
  checkBinding();
  if(legacyPending(uid))throw Object.assign(Error('Hay una operación anterior sin base identificada. Conservamos su referencia; necesita revisión antes de guardar.'),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});
  const raw=binding.storage.getItem(descriptorKey(uid));return raw?JSON.parse(raw):null;
 }
 function session(){
  checkBinding();const user=root.fbAuth?.currentUser,role=root.currentRole,uid=root.currentUserUid,permissions=root.PERMISOS_ROLES?.[role],revision=permissions?.indiceRevision;
  if(!tokenSession||tokenSession.user!==user||uid!==user?.uid||tokenSession.epoch!==(root._svOperacionesSesionEpoch||0)||root._impersonacionOriginal||!Number.isSafeInteger(revision)||revision<0||!permissions)throw fail();
  const accessVersion=tokenSession.accessVersion;
  return {uid,role,permissions,...(tokenSession.paymentHistorySession?{paymentHistorySession:tokenSession.paymentHistorySession}:{}),permissionRevision:revision,accessVersion,authorityRevision:canonical([binding.database,uid,role,tokenSession.epoch,revision,accessVersion,permissions,...(tokenSession.paymentHistorySession?[tokenSession.paymentHistorySession]:[])])};
 }
 async function ready({captureOrder=false,exclusive=false,resolveOnly=false,verification=false}={}){
  if(!sdk||!writer||root._impersonacionOriginal)throw fail();checkBinding();
  const user=root.fbAuth?.currentUser,epoch=root._svOperacionesSesionEpoch||0,role=root.currentRole,permissions=root.PERMISOS_ROLES?.[role],authority=canonical(permissions);
  if(!user||root.currentUserUid!==user.uid)throw fail();
  // La ausencia de intento sólo describe almacenamiento local. No concede acceso.
  const localOnly=resolveOnly&&!hasPending();
  const token=await (localOnly?null:user.getIdTokenResult());checkBinding();
  if(user!==root.fbAuth?.currentUser||root.currentUserUid!==user.uid||epoch!==(root._svOperacionesSesionEpoch||0)||role!==root.currentRole||authority!==canonical(root.PERMISOS_ROLES?.[role]))throw fail();
  if(localOnly){
   if(root._impersonacionOriginal||!Number.isSafeInteger(permissions?.indiceRevision)||permissions.indiceRevision<0||hasPending())throw fail();
   return null;
  }
  const captured={user,epoch,accessVersion:token.claims?.svAccessVersion??null};tokenSession=captured;
  const actor=session();
  // Sólo la ausencia local de un intento permite terminar aquí. Captura,
  // envío y cualquier recuperación real siguen consultando el protocolo.
  if(resolveOnly && !hasPending())return null;
  const protocol=(await sdk.get(sdk.ref(binding.db,'sv_purchase_protocol/config'))).val();checkBinding();
  if(tokenSession!==captured||actor.authorityRevision!==session().authorityRevision)throw fail();
  const demo=protocol?.schema===2&&typeof protocol.paymentHistorySession==='string'&&/^demo-[-A-Za-z0-9_]{8,80}$/.test(protocol.paymentHistorySession);
  // La configuración remota nunca habilita el ensayo. La verificación histórica sólo resuelve por ID.
  const normal=protocol?.schema===1&&protocol.paymentHistorySession===undefined;
  if(!(normal||demo&&(verification||protocol.paymentHistorySession===paymentHistoryDemo))||protocol.ready!==true||protocol.approvalSchema!==2)throw Object.assign(Error('El guardado de Compras todavía no está habilitado.'),{code:'SV_PURCHASE_NOT_READY'});
  if(exclusive){
   if(!normal||paymentHistoryDemo!==undefined||captured.accessVersion!==null&&(!Number.isSafeInteger(captured.accessVersion)||captured.accessVersion<0))throw fail();
   verifyExclusion(protocol,binding.database,Date.now());
  }
  if(demo)captured.paymentHistorySession=protocol.paymentHistorySession;
  const result=session();
  if(captureOrder)orderAccess.set(result,structuredClone(protocol));
  return result;
 }

 function notifyStatus(){if(root.document&&typeof root.CustomEvent==='function')root.document.dispatchEvent(new root.CustomEvent('sisventas:purchase-write-status'));}
 function hasPending(){const uid=root.currentUserUid;if(!uid||root.fbAuth?.currentUser?.uid!==uid||!bindingCurrent())return false;return legacyPending(uid)||binding.storage.getItem(descriptorKey(uid))!==null;}
 function pendingFor(uid){return readDescriptor(uid);}

 function canResolvePending(){
  const uid=root.currentUserUid,role=root.currentRole,permissions=root.PERMISOS_ROLES?.[role];
  if(!writer||!bindingCurrent()||!uid||root.fbAuth?.currentUser?.uid!==uid||root._impersonacionOriginal||
    !Number.isSafeInteger(permissions?.indiceRevision)||permissions.indiceRevision<0)return false;
  try{
   const pending=pendingFor(uid);
   return (pending?.originRole===undefined||pending.originRole===role)&&typeof pending?.operationId==='string'&&/^[-A-Za-z0-9_]{8,160}$/.test(pending.operationId)&&
    ['request','committing','projecting'].includes(pending.phase)&&typeof pending.kind==='string'&&
    !!pending.input&&typeof pending.input==='object'&&!Array.isArray(pending.input)&&
    allowed({role,permissions},'resolve',{targetOperationId:pending.operationId},pending);
  }catch(_){return false;}
 }
 function install(capabilities){
  if(sdk)throw Error('El guardado de Compras ya está preparado.');if(!Snapshot||!Writer)throw Error('Faltan los componentes de Compras.');
  const db=root.fbDB,app=root.fbApp,auth=root.fbAuth,database=databaseId(db,app);
  // Storage may be unavailable in a restricted browser. Keep unrelated modules usable.
  let storage;try{storage=root.sessionStorage;}catch{return false;}
  if(!db||!auth)throw fail();
  if(!storage||['getItem','setItem','removeItem'].some(key=>typeof storage[key]!=='function'))return false;
  binding=Object.freeze({db,app,auth,storage,database});const installed={...capabilities};
  const prepared=Writer({sdk:installed,db,session,subscribeSessionEnd:callback=>{root.document?.addEventListener('sisventas:session-ended',callback);return()=>root.document?.removeEventListener('sisventas:session-ended',callback);},makeId:()=> 'purchase_'+root.crypto.randomUUID(),allowed,descriptor:{get:readDescriptor,set:(uid,value)=>{checkBinding();if(legacyPending(uid))throw Object.assign(Error('La operación anterior requiere identificar su base.'),{code:'SV_PURCHASE_PENDING_DATABASE_UNKNOWN'});const key=descriptorKey(uid),raw=JSON.stringify(value);storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw fail();notifyStatus();},remove:uid=>{checkBinding();storage.removeItem(descriptorKey(uid));notifyStatus();}}});
  sdk=installed;writer=prepared;
 }

 async function capture(path){const actor=await ready({captureOrder:typeof path==='string'&&path.startsWith('sisventas/ordenes/')});if(typeof path!=='string'||!/^sisventas\/(ordenes|listas_materiales|ventas)\/[-A-Za-z0-9_]{1,160}$/.test(path))throw fail();if(path.startsWith('sisventas/ordenes/')?policy()?.moduleAllowed(actor.role,actor.permissions,'ordenes')!==true:!allowed(actor,'prepare-sale',{}))throw denied();const value=(await sdk.get(sdk.ref(binding.db,path))).val();if(!value||actor.authorityRevision!==session().authorityRevision)throw fail();const result=Object.freeze({path,value:structuredClone(value),expectedHash:await Snapshot.digest(value)});if(actor.authorityRevision!==session().authorityRevision)throw fail();snapshots.set(result,{protocol:orderAccess.get(actor),path,expectedHash:result.expectedHash,authorityRevision:actor.authorityRevision});return result;}
 async function execute(kind,input,snapshot,checkReceipt,localCurrent){
  const actor=await ready({exclusive:kind==='receipt'&&!!checkReceipt});
  if(kind==='receipt'){localCurrent?.();checkReceipt?.();}
  if(!allowed(actor,kind,input))throw denied();let expectedHash;
  if(kind==='manual-order'){if(snapshot)throw fail();expectedHash=await Snapshot.digest(null);}
  else{const saved=snapshots.get(snapshot),domain=kind==='prepare-sale'?'ventas':(['confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','joint-split','materialize-split'].includes(kind)||kind==='recover-journal'&&input.target==='list')?'listas_materiales':'ordenes',id=kind==='recover-journal'?input.key:domain==='ventas'?input.saleKey:domain==='ordenes'?input.orderKey:input.listKey;if(!saved||saved.authorityRevision!==actor.authorityRevision||saved.path!=='sisventas/'+domain+'/'+id)throw fail();expectedHash=saved.expectedHash;}
  if(actor.authorityRevision!==session().authorityRevision)throw fail();return writer.execute({kind,input:{...structuredClone(input),expectedHash}});
 }
 async function gatherSources(input){const actor=await ready();if(!allowed(actor,'gather-sources',input)||!input||!Array.isArray(input.sources)||input.sources.length<1||input.sources.length>20)throw fail();const expectedHash=input.preparationKey===null?await Snapshot.digest(null):input.expectedPreparationHash;if(typeof expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(expectedHash))throw fail();return writer.execute({kind:'gather-sources',input:{...structuredClone(input),expectedHash}});}
 async function pendingAtClick(resolveOnly){
  const uid=root.currentUserUid;
  if(!uid||root.fbAuth?.currentUser?.uid!==uid||root._impersonacionOriginal)throw fail();
  const before=pendingFor(uid);
  const actor=await ready({resolveOnly,verification:true});
  const pending=pendingFor(uid);
  if(canonical(before)!==canonical(pending))throw Object.assign(Error('Cambió la operación pendiente. Revisá la compra antes de verificar.'),{code:'SV_PURCHASE_UNRESOLVED'});
  return {actor,pending};
 }
 async function resolvePending(){
  const {pending}=await pendingAtClick(false);
  if(!pending)return {pending:false};
  return writer.resolvePending(pending.operationId);
 }
 function verifyHistoricalReceiptAccess(snapshot){
  const saved=snapshots.get(snapshot),actor=session();
  if(!saved?.protocol||saved.authorityRevision!==actor.authorityRevision||
     paymentHistoryDemo!==undefined||actor.accessVersion!==null&&(!Number.isSafeInteger(actor.accessVersion)||actor.accessVersion<0))throw fail();
  if(!allowed(actor,'receipt',{}))throw denied();
  verifyExclusion(saved.protocol,binding.database,Date.now());
 }
 async function verifyReceiptAccess(){
  const actor=await ready({verification:hasPending()});if(!allowed(actor,'receipt',{}))throw denied();
 }
 async function resolveReceipt(orderKey){
  const {actor,pending}=await pendingAtClick(true);
  if(!actor){
   checkBinding();
   if(hasPending())throw Object.assign(Error('Hay una operación pendiente. Volvé a verificarla.'),{code:'SV_PURCHASE_UNRESOLVED'});
   return {status:'none',orderKey};
  }
  if(!pending)return {status:'none',orderKey};
  if(pending.kind!=='receipt'||pending.input?.orderKey!==orderKey)throw Object.assign(Error('Verificá la otra operación pendiente antes de recibir esta orden.'),{code:'SV_PURCHASE_UNRESOLVED'});
  const result=await writer.resolvePending(pending.operationId);
  return {status:result.committed===true?'committed':result.committed===false?'rejected':'none',orderKey};
 }
 function watchActive(callback){
  if(!sdk||typeof callback!=='function')throw fail();checkBinding();
  const user=root.fbAuth?.currentUser,uid=root.currentUserUid,db=root.fbDB,role=root.currentRole,epoch=root._svOperacionesSesionEpoch||0,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
  const sessionValid=root.svCapturarContextoOperacion?.();let closed=false,unsubscribe=null;
  const current=()=>!closed&&bindingCurrent()&&!!user&&user.uid===uid&&user===root.fbAuth?.currentUser&&uid===root.currentUserUid&&db===root.fbDB&&role===root.currentRole&&epoch===(root._svOperacionesSesionEpoch||0)&&revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&!root._impersonacionOriginal&&(!sessionValid||sessionValid());
  const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'];
  function changed(){if(!current())stop();}
  function stop(){if(closed)return;closed=true;unsubscribe?.();events.forEach(name=>root.document?.removeEventListener(name,name==='sisventas:session-ended'?stop:changed));}
  if(!current())throw fail();events.forEach(name=>root.document?.addEventListener(name,name==='sisventas:session-ended'?stop:changed));
  try{unsubscribe=sdk.onValue(sdk.ref(db,'sv_purchase_commercial_active'),snapshot=>{if(!current())return stop();callback({pending:snapshot.val()!==null});},()=>{if(!current())return stop();callback({pending:true,error:true});});if(closed)unsubscribe?.();}
  catch(error){stop();throw error;}return stop;
 }

 return Object.freeze({install,capture,execute,gatherSources,resolvePending,resolveReceipt,verifyHistoricalReceiptAccess,verifyReceiptAccess,hasPending,canResolvePending,watchActive});
});
