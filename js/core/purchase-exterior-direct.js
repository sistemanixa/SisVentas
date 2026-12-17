(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports={create:factory};else root.SVPurchaseExteriorDirect=factory(root);})(typeof window==='object'?window:null,function create(root,dependencies){
 'use strict';
 dependencies=dependencies||{};
 const Plan=dependencies.plan||root.SVPurchaseExteriorDirectPlan;
 const Snapshot=dependencies.snapshot||root.SVPurchaseSourceSnapshot;
 const Simulator=dependencies.simulator||root.SVPurchaseSimulatorDTO;
 const timeoutMs=dependencies.timeoutMs??30000;
 const kinds={saveDraft:'exterior-draft-save',discardDraft:'exterior-draft-discard',closeExteriorPurchase:'exterior-close'};
 let sdk,busy=false;
 const fail=(message,code='SV_PURCHASE_EXTERIOR_REVIEW')=>Object.assign(Error(message),{code});
 const clone=value=>structuredClone(value);
 const key=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
 const notify=()=>{if(root.document&&root.CustomEvent)root.document.dispatchEvent(new root.CustomEvent('sisventas:purchase-write-status'));};
 function databaseId(db,app){
  let url;try{url=new URL(db?.app?.options?.databaseURL??app?.options?.databaseURL);}catch{throw fail('Falta identificar la base de Compras.','SV_PURCHASE_SESSION');}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||db?.app&&app&&db.app!==app)throw fail('Falta identificar la base de Compras.','SV_PURCHASE_SESSION');
  return url.origin;
 }
 const legacyKey=uid=>'sv:purchase:exterior-direct:'+uid;
 const storageKey=actor=>'sv:purchase:exterior-direct:v2:'+encodeURIComponent(actor.database)+':'+encodeURIComponent(actor.uid);
 const unresolved=()=>fail('Todavía no se puede confirmar el mismo guardado. No se reenvió.','SV_PURCHASE_EXTERIOR_UNCONFIRMED');
 function saved(actor){
  current(actor);
  if(actor.storage.getItem(legacyKey(actor.uid))!==null)throw fail('Hay un guardado anterior sin base identificada. Se conserva para revisión.','SV_PURCHASE_PENDING_DATABASE_UNKNOWN');
  const text=actor.storage.getItem(storageKey(actor));if(text===null)return null;
  let value;try{value=JSON.parse(text);}catch{throw unresolved();}
  if(!value||!key(value.operationId)||!Object.values(kinds).includes(value.kind)||!key(value.listKey)||!Number.isSafeInteger(value.expectedRevision)||value.expectedRevision<0||!/^[a-f0-9]{64}$/.test(value.inputHash))throw unresolved();
  return value;
 }
 function store(actor,value){
  if(saved(actor)!==null)throw unresolved();
  current(actor);
  try{const k=storageKey(actor),text=JSON.stringify(value);actor.storage.setItem(k,text);if(actor.storage.getItem(k)!==text)throw Error();}
  catch{throw fail('No se pudo conservar el guardado en esta pestaña. No se enviaron cambios.');}
  notify();
 }
 function remove(actor,pending){
  const actual=saved(actor);
  if(!actual||['operationId','listKey','kind','expectedRevision','inputHash'].some(k=>actual[k]!==pending[k]))throw unresolved();
  actor.storage.removeItem(storageKey(actor));notify();
 }
 function capture(write=true){const user=root.fbAuth?.currentUser,uid=root.currentUserUid,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;if(!sdk||!user||uid!==user.uid||write&&role!=='admin'||root._impersonacionOriginal||!Number.isSafeInteger(revision)||revision<0)throw fail('Volvé a abrir Compras con tu cuenta.','SV_PURCHASE_SESSION');return{user,uid,role,revision,write,epoch:root._svOperacionesSesionEpoch||0,db:root.fbDB,app:root.fbApp,auth:root.fbAuth,storage:root.sessionStorage};}
 function current(actor){const now=capture(actor.write);if(['user','uid','role','revision','epoch','db','app','auth','storage'].some(field=>now[field]!==actor[field])||actor.database!==undefined&&databaseId(now.db,now.app)!==actor.database)throw fail('La sesión cambió. Volvé a abrir la compra.','SV_PURCHASE_SESSION');}
 function bounded(promise,actor){let timer,stop=()=>{};const end=new Promise((_,reject)=>{const handler=()=>reject(fail('La sesión cambió.','SV_PURCHASE_SESSION'));root.document?.addEventListener?.('sisventas:session-ended',handler);stop=()=>root.document?.removeEventListener?.('sisventas:session-ended',handler);});return Promise.race([promise,end,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('El guardado sigue pendiente. Verificá esta misma operación.','SV_PURCHASE_EXTERIOR_PENDING')),timeoutMs);})]).then(value=>{current(actor);return value;}).finally(()=>{clearTimeout(timer);stop();});}
 async function read(path,actor){current(actor);const snapshot=await bounded(sdk.get(sdk.ref(actor.db,path)),actor);current(actor);return snapshot.val();}
 async function query(path,field,value,actor){if(path!=='sisventas/ordenes'||field!=='listaMaterialesId'||!key(value)||!['query','orderByChild','equalTo','limitToFirst'].every(name=>typeof sdk[name]==='function'))throw fail('No se pudo verificar si existen órdenes previas.');current(actor);const ref=sdk.query(sdk.ref(actor.db,path),sdk.orderByChild(field),sdk.equalTo(value),sdk.limitToFirst(1));const snapshot=await bounded(sdk.get(ref),actor);current(actor);return snapshot.val();}
 async function ready(){const actor=capture();actor.database=databaseId(actor.db,actor.app);const token=await bounded(actor.user.getIdTokenResult(),actor);actor.accessVersion=token.claims?.svAccessVersion??null;const protocol=await read('sv_purchase_protocol/config',actor);if(protocol?.schema!==1||protocol.ready!==true||protocol.exteriorDirectSchema!==1)throw fail('El cierre directo de Compras todavía no está habilitado.','SV_PURCHASE_NOT_READY');return actor;}
 const resultPath=pending=>(pending.kind==='exterior-close'?'sv_purchase_changes/':'sv_purchase_exterior_draft_ops/')+pending.operationId;
 function validateCounter(counter){if(counter!==null&&(counter.schema!==1||counter.status!=='discarded'||!Number.isSafeInteger(counter.revision)||counter.revision<1||!key(counter.operationId)||!key(counter.actorUid)||!/^[a-f0-9]{64}$/.test(counter.inputHash)||!Number.isSafeInteger(counter.sourceReadRevision)||counter.sourceReadRevision<0))throw fail('El estado de la preparación necesita revisión.');return counter;}
 async function captureDraft({listKey}){if(!key(listKey))throw fail('La lista no es válida.');const actor=capture(false),[draft,counter]=await Promise.all([read('sv_purchase_exterior_drafts/'+listKey,actor),read('sv_purchase_exterior_draft_counters/'+listKey,actor)]);validateCounter(counter);if(draft!==null&&(draft.schema!==1||draft.flow!=='exterior-direct'||!Number.isSafeInteger(draft.revision)||draft.revision<1||!['draft','discarded','committed'].includes(draft.status)||counter&&draft.revision<=counter.revision))throw fail('El borrador necesita revisión.');return{draft,counter,revision:draft?.revision??counter?.revision??0,discarded:draft?.status==='discarded'||draft===null&&counter!==null};}
 function watchDraftStatus({listKey},callback){
  if(!key(listKey)||typeof callback!=='function')throw fail('La lista no es válida.');
  const actor=capture(false),stops=[],events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'];let stopped=false,status,counter,seen=0;
  function retire(){if(stopped)return;stopped=true;stops.forEach(stop=>stop());events.forEach(name=>root.document?.removeEventListener?.(name,onSession));}
  function onSession(event){if(event.type==='sisventas:session-ended')return retire();try{current(actor);}catch(_){retire();}}
  function rejected(error){if(stopped)return;retire();if(error.code!=='SV_PURCHASE_SESSION')callback({error});}
  events.forEach(name=>root.document?.addEventListener?.(name,onSession));
  for(const [path,bit]of [['sv_purchase_exterior_drafts/'+listKey+'/status',1],['sv_purchase_exterior_draft_counters/'+listKey,2]]){if(stopped)break;try{const stop=sdk.onValue(sdk.ref(actor.db,path),snapshot=>{if(stopped)return;try{current(actor);const value=snapshot.val();current(actor);if(bit===1){if(value!==null&&!['draft','discarded','committed'].includes(value))throw fail('Estado inválido.');status=value;}else counter=validateCounter(value);seen|=bit;current(actor);if(seen===3)callback({status:status??(counter?'discarded':null)});}catch(error){rejected(error);}},rejected);stops.push(stop);if(stopped)stop();}catch(error){rejected(error);}}
  return retire;
 }
 function watchDraftCard({listKey},callback){
  if(!key(listKey)||typeof callback!=='function')throw fail('La lista no es válida.');
  const actor=capture(false);let stopped=false,unsubscribe=()=>{};
  const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'];
  function retire(){if(stopped)return;stopped=true;unsubscribe();for(const name of events)root.document?.removeEventListener?.(name,onSession);}
  function onSession(event){if(event.type==='sisventas:session-ended')return retire();try{current(actor);}catch(_){retire();}}
  function rejected(error){if(stopped)return;try{current(actor);}catch(_){retire();return;}retire();if(error.code!=='SV_PURCHASE_SESSION')callback({error});}
  for(const name of events)root.document?.addEventListener?.(name,onSession);
  try{const stop=sdk.onValue(sdk.ref(actor.db,'sv_purchase_exterior_drafts/'+listKey+'/simulator'),snapshot=>{
    if(stopped)return;
    try{current(actor);const simulator=snapshot.val();if(simulator!==null&&(typeof simulator!=='object'||Array.isArray(simulator)||simulator.version!==6))throw fail('El detalle de la preparación necesita revisión.');current(actor);callback({simulator});}catch(error){rejected(error);}
  },rejected);unsubscribe=stop;if(stopped)unsubscribe();}catch(error){rejected(error);}
  return retire;
 }
 function watchDraft({listKey},callback){if(!key(listKey)||typeof callback!=='function')throw fail('La lista no es válida.');const actor=capture(false);let stopped=false,unsubscribe=()=>{};function retire(){if(stopped)return;stopped=true;unsubscribe();root.document?.removeEventListener?.('sisventas:session-ended',retire);}root.document?.addEventListener?.('sisventas:session-ended',retire);try{const stop=sdk.onValue(sdk.ref(actor.db,'sv_purchase_exterior_drafts/'+listKey),snapshot=>{try{if(stopped)return;current(actor);const draft=snapshot.val();callback({draft,revision:draft?.revision??0});}catch(error){retire();if(error.code!=='SV_PURCHASE_SESSION')callback({error});}},error=>{if(stopped)return;try{current(actor);}catch(_){retire();return;}retire();callback({error});});unsubscribe=stop;if(stopped)unsubscribe();}catch(error){retire();throw error;}return retire;}
 // Preflight only. A provider must repeat the absence checks at commit.
 async function verifyDiscard(listKey,source,actor){
  const joint=source.origen==='conjunta',sources=source.sources??[];
  if(!Array.isArray(sources)||sources.length>20||(joint?sources.length<2:sources.length!==0)||
     sources.some(s=>!key(s?.listId)||!key(s.ventaFbKey))||
     new Set(sources.map(s=>s.listId)).size!==sources.length||
     new Set(sources.map(s=>s.ventaFbKey)).size!==sources.length)
   throw fail('Revisá los orígenes de la preparación antes de descartarla.');
  const ids=new Set([listKey,...sources.map(s=>s.listId)]);
  await Promise.all([...ids].map(async id=>{
   const order=await query('sisventas/ordenes','listaMaterialesId',id,actor);
   if(order!==null)throw fail('Hay órdenes vinculadas o no se pudo verificar su ausencia. Se conservó la preparación.');
  }));
  current(actor);
 }
 async function buildDraft({kind,input,operationId,inputHash,actor}){
  const path='sv_purchase_exterior_drafts/'+input.listKey,[source,draft,counter]=await Promise.all([read('sisventas/listas_materiales/'+input.listKey,actor),read(path,actor),read('sv_purchase_exterior_draft_counters/'+input.listKey,actor)]);validateCounter(counter);
  const refs=value=>value!=null&&Object.keys(value).length>0;
  if(!source||!['preparacion','borrador'].includes(source.estado)||source.compraConfirmacion||source.stockExistenteReservado||source.aplicacionExteriorId||source.aplicacionExteriorPendiente||source.cancelacionExteriorPendiente||source.cancelacionExteriorBloqueo||source.recepcionPendiente||source.compraConjuntaId||source.desagrupada||source.splitBase||source.splitManifest||source.simuladorParaguay?.exteriorAppliedAt||refs(source.ordenesIds))throw fail('Esta compra tiene movimientos registrados. Conservá su historial y revisala.');
  const revision=draft?.revision??counter?.revision??0,sourceReadRevision=source._svReadRevision??0;
  if(!Number.isSafeInteger(revision)||revision<0||revision!==input.expectedRevision||revision>=Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(sourceReadRevision)||sourceReadRevision<0||draft&&(draft.schema!==1||draft.flow!=='exterior-direct'||draft.status!=='draft'))throw fail('La preparación cambió. Volvé a abrirla.');
  const stamp={'.sv':'timestamp'},metadata={schema:1,flow:'exterior-direct',status:kind==='exterior-draft-discard'?'discarded':'draft',revision:revision+1,operationId,actorUid:actor.uid,updatedAt:stamp,sourceReadRevision};
  if(kind==='exterior-draft-discard'&&input.expectedSourceRevision!==undefined&&input.expectedSourceRevision!==sourceReadRevision)throw fail('La preparación cambió. Volvé a abrirla antes de descartarla.');
  if(kind==='exterior-draft-save'&&(source.gatherAdditions?.length||input.expectedSourceRevision!==undefined)&&input.expectedSourceRevision!==sourceReadRevision)throw fail('La preparación cambió. Volvé a abrirla antes de guardar.');
  const patch={};
  if(kind==='exterior-draft-discard'){
   await verifyDiscard(input.listKey,source,actor);
   patch[path]=null;patch['sv_purchase_exterior_draft_counters/'+input.listKey]={schema:1,status:'discarded',revision:revision+1,operationId,actorUid:actor.uid,inputHash,sourceReadRevision,updatedAt:stamp};}
  else{
   const document={...metadata};
   if(kind==='exterior-draft-save'){
    if(!Simulator?.validate||input.snapshot?.exteriorAppliedAt!==undefined||input.snapshot?.exteriorAppliedBy!==undefined)throw fail('El borrador no admite aplicar costos.');
    Simulator.validate(input.snapshot);document.simulator=clone(input.snapshot);
    const documents={...(draft?.documents||{}),...(input.documents||{})};
    for(const[id,file]of Object.entries(documents))if(!/^[a-f0-9]{64}$/.test(id)||!file||file.id!==id||typeof file.data!=='string'||!/^data:(application\/pdf|image\/(jpeg|png|webp));base64,[A-Za-z0-9+/=]+$/.test(file.data)||!Number.isSafeInteger(file.size)||file.size<1||file.size>2*1024*1024||file.data.length>2800000)throw fail('El comprobante no es válido.');
    if(Object.keys(documents).length)document.documents=clone(documents);
   }
   if(draft){
    for(const[field,value]of Object.entries(metadata))patch[path+'/'+field]=value;
    patch[path+'/simulator']=document.simulator;
    for(const[id,file]of Object.entries(document.documents||{}))if(!Object.hasOwn(draft.documents||{},id))patch[path+'/documents/'+id]=file;
   }else patch[path]=document;
  }
  patch['sv_purchase_exterior_draft_ops/'+operationId]={schema:1,flow:'exterior-direct',kind,operationId,actorUid:actor.uid,listKey:input.listKey,inputHash,beforeRevision:revision,afterRevision:revision+1,sourceReadRevision,at:stamp};
  return{patch};
 }
 function waitProjected(operationId,actor){return new Promise((resolve,reject)=>{let unsubscribe=()=>{},timer,finished=false;const end=()=>finish(fail('La sesión cambió.','SV_PURCHASE_SESSION'));function finish(error){if(finished)return;finished=true;clearTimeout(timer);unsubscribe();root.document?.removeEventListener?.('sisventas:session-ended',end);error?reject(error):resolve();}root.document?.addEventListener?.('sisventas:session-ended',end);timer=setTimeout(()=>finish(fail('La compra se guardó y falta actualizar el listado. Verificá esta misma operación.','SV_PURCHASE_EXTERIOR_PENDING')),timeoutMs);try{current(actor);const stop=sdk.onValue(sdk.ref(actor.db,'sv_purchase_pending/'+operationId),snapshot=>{try{current(actor);const value=snapshot.val();if(value===null)finish();else if(value!==true)throw fail('El resultado de la compra necesita revisión.');}catch(error){finish(error);}},error=>finish(error));unsubscribe=stop;if(finished)unsubscribe();}catch(error){finish(error);}});}
 function matches(intent,pending,actor){return intent?.operationId===pending.operationId&&intent.actorUid===actor.uid&&intent.kind===pending.kind&&intent.inputHash===pending.inputHash&&intent.listKey===pending.listKey&&intent.flow==='exterior-direct'&&(pending.kind==='exterior-close'?intent.schema===4&&intent.draft?.beforeRevision===pending.expectedRevision&&intent.draft?.afterRevision===pending.expectedRevision+1:intent.schema===1&&intent.beforeRevision===pending.expectedRevision&&intent.afterRevision===pending.expectedRevision+1);}
 async function finish(pending,actor,intent){if(!matches(intent,pending,actor))throw fail('El comprobante de guardado no coincide.','SV_PURCHASE_RECEIPT_INVALID');if(pending.kind==='exterior-close')await waitProjected(pending.operationId,actor);current(actor);remove(actor,pending);return{committed:true,projected:true,operationId:pending.operationId,draftRevision:pending.kind==='exterior-close'?intent.draft.afterRevision:intent.afterRevision,kind:pending.kind,listKey:pending.listKey};}
 async function execute(action,input){if(busy)throw fail('Ya se está guardando esta compra.','SV_PURCHASE_BUSY');busy=true;try{const actor=await ready(),kind=kinds[action];if(!kind||!input||!key(input.listKey)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)throw fail('Volvé a abrir la preparación antes de guardar.');if(action!=='discardDraft'&&(!input.snapshot||typeof input.snapshot!=='object'||Array.isArray(input.snapshot)))throw fail('Falta la preparación de compra.');const clean={kind,listKey:input.listKey,expectedRevision:input.expectedRevision,...(input.expectedSourceRevision!==undefined?{expectedSourceRevision:input.expectedSourceRevision}:{}),...(action==='discardDraft'?{}:{snapshot:clone(input.snapshot)}),...(input.documents?{documents:clone(input.documents)}:{})},inputHash=await Snapshot.digest(clean);current(actor);let pending=saved(actor);if(pending&&(pending.kind!==kind||pending.listKey!==input.listKey||pending.expectedRevision!==input.expectedRevision||pending.inputHash!==inputHash))throw fail('Primero verificá el guardado pendiente.','SV_PURCHASE_UNRESOLVED');if(pending){const existing=await read(resultPath(pending),actor);if(existing!==null)return await finish(pending,actor,existing);throw unresolved();}else pending={operationId:'exterior_'+root.crypto.randomUUID(),kind,listKey:input.listKey,expectedRevision:input.expectedRevision,inputHash};
  if(kind==='exterior-close'&&typeof Plan?.build!=='function')throw fail('No se pudo preparar el guardado directo.','SV_PURCHASE_NOT_READY');
  const plan=kind==='exterior-close'?await Plan.build({kind,input:clean,operationId:pending.operationId,inputHash,actor:{uid:actor.uid,role:actor.role,permissionRevision:actor.revision,accessVersion:actor.accessVersion},read:path=>read(path,actor),query:(path,field,value)=>query(path,field,value,actor)}):await buildDraft({kind,input:clean,operationId:pending.operationId,inputHash,actor});current(actor);
  const intent=plan?.patch?.[resultPath(pending)];if(!matches(intent,pending,actor)||!plan.patch||Object.keys(plan.patch).some(path=>/^sv_purchase_(requests|approvals|approval_sources)(\/|$)/.test(path)))throw fail('El plan directo necesita revisión.');
  store(actor,pending);current(actor);let updateError;
  try{await bounded(sdk.update(sdk.ref(actor.db),plan.patch),actor);}catch(error){updateError=error;if(error.code==='SV_PURCHASE_SESSION')throw error;}
  const committed=await read(resultPath(pending),actor);
  if(committed===null){if(['PERMISSION_DENIED','permission-denied','database/permission-denied'].includes(updateError?.code)){remove(actor,pending);throw updateError;}throw fail('Hay que verificar este mismo guardado antes de continuar.','SV_PURCHASE_EXTERIOR_UNCONFIRMED');}
  return await finish(pending,actor,committed);
 }finally{busy=false;}}
 async function resolvePending({listKey}={}){
  if(busy)throw fail('Ya se está verificando esta compra.','SV_PURCHASE_BUSY');
  busy=true;
  try{
   const actor=capture();actor.database=databaseId(actor.db,actor.app);
   const pending=saved(actor);if(!pending)return{pending:false};
   if(listKey!==undefined&&listKey!==pending.listKey)throw unresolved();
   const intent=await read(resultPath(pending),actor);if(intent===null)throw unresolved();
   return await finish(pending,actor,intent);
  }finally{busy=false;}
 }
 function install(capabilities){if(sdk)throw Error('El guardado directo de Compras ya está preparado.');if(!Snapshot||!['get','update','ref','onValue'].every(name=>typeof capabilities?.[name]==='function'))throw Error('Faltan componentes de Compras.');sdk={...capabilities};}
 return Object.freeze({install,captureDraft,watchDraftStatus,watchDraftCard,watchDraft,saveDraft:input=>execute('saveDraft',input),discardDraft:input=>execute('discardDraft',input),closeExteriorPurchase:input=>execute('closeExteriorPurchase',input),resolvePending,hasPending:()=>{const uid=root.currentUserUid;if(!uid||root.fbAuth?.currentUser?.uid!==uid)return false;const actor=capture(false);actor.database=databaseId(actor.db,actor.app);return actor.storage.getItem(legacyKey(uid))!==null||actor.storage.getItem(storageKey(actor))!==null;}});
});
