(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports={create:api};else root.SVOTLifecycle=api(root);})(typeof window==='object'?window:null,function(){
'use strict';
const clone=v=>JSON.parse(JSON.stringify(v));
const fields={close:['conformidadCliente','nombreConformidad','observacionesCierre'],custody:['materiales','custodiaIniciada','custodiaRendida','custodiaRendidaEn','custodiaRendidaPor'],return:['materiales'],delivery:['entregas','undoDelivery']};
return function create(root){
 const busy=new Set(),preparations=new WeakMap(),confirmed=new Map(),intents=new Map();
 let direct, directRetired=false;
 const retired=()=>Object.assign(Error('El circuito directo de OT se cerró. Volvé a abrir la OT.'),{code:'SV_OT_DIRECT_RETIRED'});
 // El puente físico no implementa el cierre comercial. Elegir la ruta antes de preparar.
 function physical(kind){return !!direct&&['delivery','custody','return'].includes(kind);}
 function route(kind){
  if(!Object.hasOwn(fields,kind))throw Error('Operación de OT no reconocida.');
  if(kind!=='close'&&directRetired&&!direct)throw retired();
  return physical(kind)?'direct':'service';
 }
 function uninstallDirect(){
  if(!direct)return;
  direct=undefined;
  directRetired=true;
 }
 function identity(){return{uid:root.currentUserUid,user:root.fbAuth?.currentUser,role:root.currentRole,db:root.fbDB,epoch:root._svOperacionesSesionEpoch||0,permissionRevision:root.PERMISOS_ROLES?.[root.currentRole]?.indiceRevision};}
 function same(c){const n=identity();return !root._impersonacionOriginal&&c.uid&&n.user?.uid===n.uid&&Object.keys(n).every(k=>n[k]===c[k]);}
 function startDirectTest({enabled,fetch}={}){
  const databaseURL=root.fbApp?.options?.databaseURL;
  if(enabled!==true||!['127.0.0.1','localhost'].includes(root.location?.hostname)||
   databaseURL!=='https://fixture.invalid/'||root.fbDB?.app!==root.fbApp||
   typeof fetch!=='function')throw Error('El arranque de prueba de OT requiere una base ficticia.');
  const port=root.SVOTFirebaseRead.create({databaseURL,fetch,capture:identity,
   current:actor=>same(actor)&&root.fbApp?.options?.databaseURL===databaseURL&&root.navigator?.onLine!==false});
  installDirect(port);
 }
 function installDirect({readFresh,isService,accessVersion,refreshAccess,joint}){
  if(direct||!root.SVStockCleanOTSession?.create||typeof readFresh!=='function'||typeof isService!=='function'||
   typeof accessVersion!=='function'||typeof root.fbRef!=='function'||typeof root.fbUpdate!=='function')throw Error('No está listo el circuito directo de OT.');
  const db=root.fbDB,databaseURL=root.fbApp?.options?.databaseURL,storage=root.sessionStorage;
  if(!db||!databaseURL||!storage)throw Error('No está lista la sesión de OT.');
  const capture=()=>({...identity(),name:root.currentUser,accessVersion:accessVersion()});
  const active=()=>direct===installed;
  const checkActive=()=>{if(!active())throw retired();};
  const current=actor=>active()&&db===root.fbDB&&databaseURL===root.fbApp?.options?.databaseURL&&
   Object.is(actor.accessVersion,accessVersion())&&same(actor)&&root.navigator?.onLine!==false;
  async function readConfirmed(otKey){
   const actor=capture();if(!current(actor))throw Error('La sesión cambió.');
   const result=await readFresh('sisventas/ordenes_trabajo/'+otKey);
   if(!current(actor))throw Error('La sesión cambió.');
   return result;
  }
  const session=root.SVStockCleanOTSession.create({sessionStorage:storage,databaseURL,readFresh,joint,
   update:async patch=>{
    checkActive();
    await root.fbUpdate(root.fbRef(db),patch);
    // A retired caller must recover the submitted operation from persisted evidence.
    checkActive();
   },capture,current,isService,operationId:()=>root.crypto.randomUUID(),
   readConfirmed});
  const installed=Object.freeze({jointCommit:typeof joint==='function',
   prepare:async (...args)=>{await refreshAccess?.();checkActive();const result=await session.prepare(...args);checkActive();return result;},
   save:async (ot,draft,options)=>{if(!options?.prepared)await refreshAccess?.();checkActive();return session.save(ot,draft,options);},
   resolve:async (...args)=>{await refreshAccess?.();checkActive();return session.resolve(...args);}
  });
  direct=installed;
  directRetired=false;
 }
 function signature(ot){return typeof root.otHuellaDetalle==='function'?root.otHuellaDetalle(ot):JSON.stringify(ot);}
 // Presentation acknowledgement only. It never authorizes a write or replaces
 // the original/hash checks on the server, and it does not expire by a clock.
 function rememberSnapshot(ot){if(!ot?.fbKey)return;confirmed.delete(ot.fbKey);confirmed.set(ot.fbKey,{...identity(),signature:signature(ot)});while(confirmed.size>4)confirmed.delete(confirmed.keys().next().value);refreshNotice(ot.fbKey);}
 function snapshotStatus(ot){const id=ot?.fbKey,pending=intents.get(id),saved=confirmed.get(id);if(pending&&same(pending))return 'pending';if(saved&&!same(saved)){confirmed.delete(id);return null;}return saved?(saved.signature===signature(ot)?'confirmed':'changed'):null;}
 function refreshNotice(id,showUnknown=false){if(!root.otHuellaDetalle||!root._otDetalleHuella||!root.document)return;const current=(root.otData||[]).find(o=>o.fbKey===id);if(!current||![current.fbKey,current.id].includes(root.otActualId))return;const detail=root.document.getElementById('ot-detalle-view'),notice=root.document.getElementById('ot-aviso-cambio-externo');if(!notice||detail?.style.display!=='block')return;const status=snapshotStatus(current),next=signature(current);if(status==='confirmed'){root._otDetalleHuella=next;notice.style.display='none';}else if((status==='changed'||showUnknown&&status===null)&&next!==root._otDetalleHuella)notice.style.display='flex';}
 // One current service preparation per OT, including while headers are pending.
 const latestDelivery=new Map();
 for(const event of ['sisventas:permissions-changed','sisventas:database-changed'])root.document?.addEventListener?.(event,()=>latestDelivery.clear());
 function checkDelivery(key,generation){
  if(!generation||latestDelivery.get(key)!==generation)
   throw Object.assign(Error('La preparación de la entrega cambió. Volvé a verificar la OT.'),{svLaborAttempted:false});
 }
 async function prepare(context,{kind='custody',deliveryTicket,stockIndexes}={}){
  if(route(kind)==='direct')return direct.prepare(context,{kind});
  const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,db=root.fbDB,permissionRevision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;
  const check=()=>{if(!uid||user?.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.currentRole!==role||root.fbDB!==db||root.PERMISOS_ROLES?.[role]?.indiceRevision!==permissionRevision||root._impersonacionOriginal||(root._svOperacionesSesionEpoch||0)!==epoch)throw Error('La sesión cambió. Volvé a abrir la OT.');};check();
  const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
  if(!base||!context?.fbKey)throw Error('No está listo el registro de la OT.');
  const generation=kind==='delivery'?Symbol():null;
  if(generation){
   latestDelivery.delete(context.fbKey);
   latestDelivery.set(context.fbKey,generation);
   if(latestDelivery.size>32)latestDelivery.delete(latestDelivery.keys().next().value);
  }
  const headers=await root.SVServiceAuth.headers();check();
  const line=kind==='delivery'&&Array.isArray(stockIndexes)&&stockIndexes.length===1?stockIndexes[0]:null;
  const suffix=Number.isInteger(line)&&line>=0&&line<500?'&stockIndex='+line:'';
  const response=await root.fetch(base+'/ot/ciclo/disponible?otKey='+encodeURIComponent(context.fbKey)+'&kind='+encodeURIComponent(kind)+suffix,{method:'GET',headers,cache:'no-store',signal:AbortSignal.timeout(20000)});
  const data=await response.json();check();
  if(!response.ok||data.ok!==true||data.ready!==true||data.version!==1)throw Error(data.mensaje||'El circuito de OT está pendiente de habilitar. No se movió stock.');
  const revision=context._svListRevision??0,hasSource=['expectedOTHash','otKey','otRevision'].some(key=>Object.hasOwn(data,key));
  if(hasSource&&(!/^[a-f0-9]{64}$/.test(data.expectedOTHash||'')||data.otKey!==context.fbKey||!Number.isSafeInteger(data.otRevision)||data.otRevision<0||data.otRevision!==revision))throw Error('La OT cambió. Volvé a abrirla antes de guardar.');
  if(generation)checkDelivery(context.fbKey,generation);
  const proof=data.stockProof;
  const stockChecked=typeof deliveryTicket==='symbol'&&kind==='delivery'&&hasSource&&data.atomicStock===true&&
   Array.isArray(stockIndexes)&&stockIndexes.length>0&&proof!==null&&typeof proof==='object'&&!Array.isArray(proof)&&
   stockIndexes.every(i=>Number.isSafeInteger(i)&&i>=0&&Object.hasOwn(proof,i)&&typeof proof[i]==='string'&&/^[a-f0-9]{64}$/.test(proof[i]));
  const capability=Object.freeze({ready:true,version:data.version,atomicStock:data.atomicStock===true,...(stockChecked?{stockChecked:true,deliveryTicket}:{})});
  preparations.set(capability,{uid,user,role,db,permissionRevision,epoch,otKey:context.fbKey,revision,kind,generation,deliveryTicket:stockChecked?deliveryTicket:null,stockProof:stockChecked?Object.freeze(Object.fromEntries(stockIndexes.map(i=>[i,proof[i]]))):undefined,hash:hasSource?data.expectedOTHash:null,used:false});return capability;
 }
 async function save(context,draft,{kind='custody',action='',prepared,deliveryTicket}={}){
  if(route(kind)==='direct'){
   if(draft?.undoDelivery&&(!direct.jointCommit||root.currentRole!=='admin'||!root.tienePermiso?.('ot.entregarMateriales')))throw Error('La entrega directa requiere revisión.');
   const installed=direct;
   const actor=identity();
   const result=await installed.save(context,draft,{kind,prepared});
   if(direct!==installed||!same(actor))throw Object.assign(Error('El guardado se confirmó. Volvé a abrir la OT.'),{confirmed:true});
   rememberSnapshot(result.ot);
   return result;
  }
  if(!context?.fbKey||!fields[kind])throw Error('Falta identificar la operación de la OT.');
  if(busy.has(context.fbKey))throw Error('La OT ya se está guardando.');
  const uid=root.currentUserUid,user=root.fbAuth?.currentUser,role=root.currentRole,db=root.fbDB,permissionRevision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch||0;
  const check=()=>{if(!uid||user?.uid!==uid||root.currentUserUid!==uid||root.fbAuth?.currentUser!==user||root.currentRole!==role||root.fbDB!==db||root.PERMISOS_ROLES?.[role]?.indiceRevision!==permissionRevision||root._impersonacionOriginal||(root._svOperacionesSesionEpoch||0)!==epoch)throw Error('La sesión cambió. Volvé a abrir la OT.');};
  const undoService=kind==='delivery'&&draft?.undoDelivery?root.SISVENTAS_FUNCTIONS?.cotizadorProveedor:null;
  function checkUndo(){
   if(kind==='delivery'&&draft?.undoDelivery&&(direct||!canUndoDelivery()||root.SISVENTAS_FUNCTIONS.cotizadorProveedor!==undoService||role!=='admin'||!root.tienePermiso?.('ot.entregarMateriales')))throw Object.assign(Error('Este servicio no permite deshacer la entrega.'),{svLaborAttempted:false});
  }
  checkUndo();check();busy.add(context.fbKey);intents.set(context.fbKey,identity());
  try{
   if(!root.SVLaborWrites?.hash||!root.SVLaborWriteRecovery?.execute||!root.SVServiceAuth?.headers)throw Error('No está listo el guardado del cierre. Recargá la aplicación.');
   root.SVLaborWriteRecovery.assertAvailable();
   const path='sisventas/ordenes_trabajo/'+context.fbKey;
   let expectedOTHash,preparation;
   if(kind==='delivery'&&draft?.entregas){
    if(typeof deliveryTicket!=='symbol'||preparations.get(prepared)?.deliveryTicket!==deliveryTicket)
     throw Object.assign(Error('Actualizá SisVentas y volvé a abrir la entrega. No se movió stock.'),{svLaborAttempted:false});
   }
   if(prepared!==undefined){preparation=preparations.get(prepared);if(!preparation||preparation.used||preparation.uid!==uid||preparation.user!==user||preparation.role!==role||preparation.db!==db||preparation.permissionRevision!==permissionRevision||preparation.epoch!==epoch||preparation.otKey!==context.fbKey||preparation.revision!==(context._svListRevision??0)||preparation.kind!==kind)throw Error('La preparación de la OT cambió. Volvé a verificar antes de guardar.');preparation.used=true;expectedOTHash=preparation.hash;}
   if(kind==='delivery'&&draft?.entregas)checkDelivery(context.fbKey,preparation.generation);
   if(!expectedOTHash){const original=(await root.fbGet(root.fbRef(root.fbDB,path))).val();check();if(!original||(original._svListRevision||0)!==(context._svListRevision||0))throw Error('La OT cambió. Volvé a abrirla antes de guardar.');expectedOTHash=await root.SVLaborWrites.hash(original);check();}
   const changes={};for(const key of fields[kind])if(Object.hasOwn(draft,key))changes[key]=clone(draft[key]);
   const command={id:root.crypto.randomUUID(),otKey:context.fbKey,expectedOTHash,kind,changes,action:String(action).slice(0,240)};check();
   if(kind==='delivery'&&changes.entregas){
    if(!preparation?.stockProof)throw Object.assign(Error('El servicio no acredita la versión de stock. Actualizá el servicio antes de entregar.'),{svLaborAttempted:false});
    command.stockProof={};
    for(const {index} of changes.entregas){
     const hash=preparation.stockProof?.[index];
     if(typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))throw Error('No se pudo verificar el stock. Volvé a preparar la entrega.');
     command.stockProof[index]=hash;
    }
   }
   const digest=await root.SVLaborWrites.hash(command);check();
   const send=async()=>{
    const base=(root.SISVENTAS_FUNCTIONS?.cotizadorProveedor||'').replace(/\/$/,'');
    if(!base)throw Object.assign(Error('No está disponible el guardado del cierre.'),{svLaborAttempted:false});
    const headers=await root.SVServiceAuth.headers({'Content-Type':'application/json'});check();
    if(kind==='delivery'&&changes.entregas)checkDelivery(command.otKey,preparation.generation);
    checkUndo();const response=await root.fetch(base+'/ot/ciclo',{method:'POST',headers,body:JSON.stringify(command),cache:'no-store',signal:AbortSignal.timeout(90000)});
    const data=await response.json();check();
    if(!response.ok||data.ok!==true||data.committed!==true||data.operationId!==command.id)throw Object.assign(Error(data.mensaje||data.message||'No se pudo confirmar el cierre. Consultá la operación antes de reintentar.'),{statusCode:response.status,code:data.code,...(data.svLaborAttempted===false?{svLaborAttempted:false}:{})});
    return data;
   };
   root._otGuardandoLocalHasta=Date.now()+15000;
   const result=await root.SVLaborWriteRecovery.execute({uid,id:command.id,digest,...(kind==='close'?{otClose:true}:{})},send,check);check();
   if(result.saleStatus)try{root.document?.dispatchEvent?.(new root.CustomEvent('sisventas:commercial-write-confirmed'));}catch(_){}
   // La confirmación puede venir del recibo de una respuesta perdida. Releer,
   // sin repetir cierre, recepción ni consumo, conserva la revisión de servidor.
   let current=result.ot;
   if(!current)try{current=(await root.fbGet(root.fbRef(root.fbDB,path))).val();check();}catch(error){check();throw Object.assign(Error('Guardado confirmado. Volvé a abrir la OT para ver los datos actualizados.'),{confirmed:true});}
   if(!current)throw Object.assign(Error('El guardado se confirmó, pero la OT ya no está disponible.'),{confirmed:true});
   const ot=Object.assign({},current,{fbKey:context.fbKey});
   rememberSnapshot(ot);
   const saleStatus=result.saleStatus;if(saleStatus){const cached=root.obtenerVentasSisVentas?.().find(v=>v.fbKey===saleStatus.saleKey);if(cached)cached.estadoInst=saleStatus.estadoInst;}
   return {confirmed:true,ot,saleStatus};
  }finally{busy.delete(context.fbKey);const validIntent=same(intents.get(context.fbKey)||{});intents.delete(context.fbKey);refreshNotice(context.fbKey,validIntent);root._otGuardandoLocalHasta=Date.now()+500;}
 }
 async function resolve(ot){
  if(!direct)throw Error('No está listo el circuito directo de OT.');
  const installed=direct;
  const actor=identity();
  if(!same(actor))throw Error('La sesión cambió. Volvé a abrir la OT.');
  const result=await installed.resolve(ot);
  if(direct!==installed)throw retired();
  if(!same(actor))throw Error('La sesión cambió. Volvé a abrir la OT.');
  if(result.status==='committed'&&result.ot)rememberSnapshot(result.ot);
  return result;
 }
 for(const event of ['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed'])root.document?.addEventListener?.(event,()=>{confirmed.clear();intents.clear();latestDelivery.clear();});
 const hasJointCommit=()=>direct?.jointCommit===true;
 // Only a host that has verified this specific service may declare its undo contract.
 function canUndoDelivery(){
  if(direct)return hasJointCommit();
  const service=root.SISVENTAS_FUNCTIONS?.cotizadorProveedor;
  return !directRetired&&typeof service==='string'&&!!service.trim()&&root.SISVENTAS_FUNCTIONS.otUndoDeliveryBase===service;
 }
 return Object.freeze({hasJointCommit,canUndoDelivery,save,prepare,resolve,route,snapshotStatus,rememberSnapshot,installDirect,uninstallDirect,startDirectTest});
};
});
